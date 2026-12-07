import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';
import { newId } from '../../common/crypto';
import { round2, toNum } from '../../common/decimal';
import type { AuthContext } from '../../common/auth.types';

function resolveCyrillicFont(): { regular: string | null; bold: string | null } {
  const candidates = [
    { regular: 'C:\\Windows\\Fonts\\arial.ttf', bold: 'C:\\Windows\\Fonts\\arialbd.ttf' },
    { regular: 'C:\\Windows\\Fonts\\segoeui.ttf', bold: 'C:\\Windows\\Fonts\\segoeuib.ttf' },
    { regular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', bold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.regular)) {
      return { regular: c.regular, bold: fs.existsSync(c.bold) ? c.bold : c.regular };
    }
  }
  return { regular: null, bold: null };
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly finance: FinanceService,
  ) {}

  async listTemplates(laboratoryId: string) {
    return this.prisma.documentTemplate.findMany({
      where: { laboratoryId },
      orderBy: [{ type: 'asc' }, { isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async createTemplate(auth: AuthContext, body: any) {
    if (!body.name?.trim() || !body.type) {
      throw new BadRequestException('Template name and type are required');
    }
    if (body.isDefault) {
      await this.prisma.documentTemplate.updateMany({
        where: { laboratoryId: auth.laboratoryId, type: body.type },
        data: { isDefault: false },
      });
    }
    return this.prisma.documentTemplate.create({
      data: {
        id: newId(),
        laboratoryId: auth.laboratoryId,
        type: body.type,
        name: body.name.trim(),
        isDefault: Boolean(body.isDefault),
        configJson: body.config || {},
      },
    });
  }

  async updateTemplate(auth: AuthContext, id: string, body: any) {
    const existing = await this.prisma.documentTemplate.findFirst({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    if (!existing) throw new NotFoundException('Template not found');
    if (body.isDefault) {
      await this.prisma.documentTemplate.updateMany({
        where: { laboratoryId: auth.laboratoryId, type: existing.type },
        data: { isDefault: false },
      });
    }
    return this.prisma.documentTemplate.update({
      where: { id },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.isDefault !== undefined ? { isDefault: Boolean(body.isDefault) } : {}),
        ...(body.config !== undefined ? { configJson: body.config } : {}),
      },
    });
  }

  async deleteTemplate(auth: AuthContext, id: string) {
    await this.prisma.documentTemplate.deleteMany({
      where: { id, laboratoryId: auth.laboratoryId },
    });
    return { ok: true };
  }

  private createPdf(): { doc: PDFKit.PDFDocument; regularFont: string; boldFont: string } {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const fonts = resolveCyrillicFont();
    let regularFont = 'Helvetica';
    let boldFont = 'Helvetica-Bold';
    if (fonts.regular) {
      doc.registerFont('LabRegular', fonts.regular);
      regularFont = 'LabRegular';
    }
    if (fonts.bold) {
      doc.registerFont('LabBold', fonts.bold);
      boldFont = 'LabBold';
    }
    doc.font(regularFont);
    return { doc, regularFont, boldFont };
  }

  private collectPdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.end();
    });
  }

  async generateOrderPdf(auth: AuthContext, orderId: string): Promise<{ buffer: Buffer; filename: string }> {
    const [order, lab, template] = await Promise.all([
      this.prisma.order.findFirst({
        where: { id: orderId, laboratoryId: auth.laboratoryId, deletedAt: null },
        include: {
          doctor: true,
          technician: { include: { user: true } },
          status: true,
          teeth: { orderBy: { toothCode: 'asc' } },
          items: true,
        },
      }),
      this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } }),
      this.prisma.documentTemplate.findFirst({
        where: { laboratoryId: auth.laboratoryId, type: 'order_ticket', isDefault: true },
      }),
    ]);

    if (!order || !lab) throw new NotFoundException('Наряд не знайдено');
    const cfg = (template?.configJson as any) || {
      showLogo: true,
      showLabRequisites: true,
      showToothFormula: true,
      showPricesToDoctor: true,
      showTechPay: false,
      showSignatures: true,
      footerNote: '',
    };

    const { doc, regularFont, boldFont } = this.createPdf();

    // Header
    doc.font(boldFont).fontSize(18).fillColor('#0F172A').text(lab.name, 42, 42);
    doc.font(regularFont).fontSize(9).fillColor('#475569');
    if (cfg.showLabRequisites !== false) {
      const reqLine = [lab.address, lab.phone, lab.email].filter(Boolean).join('  •  ');
      if (reqLine) doc.text(reqLine, 42, 66);
    }

    doc.font(boldFont).fontSize(14).fillColor('#0D9488').text(`НАРЯД № ${order.orderNumber}`, 360, 42, { align: 'right', width: 190 });
    doc.font(regularFont).fontSize(9).fillColor('#475569').text(`Статус: ${order.status.name}`, 360, 62, { align: 'right', width: 190 });

    doc.moveTo(42, 88).lineTo(553, 88).strokeColor('#CBD5E1').stroke();

    // Info Grid
    let y = 102;
    doc.font(boldFont).fontSize(10).fillColor('#0F172A').text('Лікар / Клініка:', 42, y);
    doc.font(regularFont).text(`${order.doctor.fullName}${order.doctor.clinicName ? ` (${order.doctor.clinicName})` : ''}`, 145, y);

    doc.font(boldFont).text('Дата видачі (прийому):', 345, y);
    doc.font(regularFont).text((order.issuedDate || order.createdAt).toLocaleDateString('uk-UA'), 468, y);

    y += 18;
    doc.font(boldFont).text('Пацієнт:', 42, y);
    doc.font(regularFont).text(`${order.patientName}${order.toothShade ? ` • Відтінок: ${order.toothShade}` : ''}`, 145, y);

    doc.font(boldFont).text('Дедлайн (здача):', 345, y);
    doc.font(regularFont).text(order.dueDate.toLocaleDateString('uk-UA'), 468, y);

    y += 18;
    doc.font(boldFont).text('Відпов. технік:', 42, y);
    doc.font(regularFont).text(order.technician?.user.fullName || 'Не призначено', 145, y);

    doc.font(boldFont).text('Пріоритет:', 355, y);
    doc.font(regularFont).text(order.priority.toUpperCase(), 455, y);

    // Tooth Formula summary
    y += 28;
    if (cfg.showToothFormula !== false && order.teeth.length > 0) {
      doc.font(boldFont).fontSize(11).fillColor('#0F172A').text('Зубна формула (FDI):', 42, y);
      y += 16;
      const teethSummary = order.teeth
        .map((t) => `${t.toothCode} [${t.state}]${t.comment ? ` (${t.comment})` : ''}`)
        .join(', ');
      doc.font(regularFont).fontSize(9.5).fillColor('#334155').text(teethSummary, 42, y, { width: 510 });
      y = doc.y + 14;
    }

    // Works Table
    doc.font(boldFont).fontSize(11).fillColor('#0F172A').text('Перелік робіт:', 42, y);
    y += 18;

    doc.rect(42, y, 511, 22).fill('#F1F5F9');
    doc.font(boldFont).fontSize(9).fillColor('#0F172A');
    doc.text('Назва роботи', 48, y + 6, { width: 220 });
    doc.text('Зуби', 272, y + 6, { width: 85 });
    doc.text('К-сть', 360, y + 6, { width: 40, align: 'right' });
    if (cfg.showPricesToDoctor !== false) {
      doc.text('Ціна', 405, y + 6, { width: 65, align: 'right' });
      doc.text('Сума', 475, y + 6, { width: 72, align: 'right' });
    }
    y += 26;

    doc.font(regularFont).fontSize(9).fillColor('#1E293B');
    for (const item of order.items) {
      const teethStr = Array.isArray(item.toothCodesJson)
        ? (item.toothCodesJson as string[]).join(', ')
        : '';
      doc.text(item.titleSnapshot, 48, y, { width: 220 });
      doc.text(teethStr || '—', 272, y, { width: 85 });
      doc.text(String(toNum(item.quantity)), 360, y, { width: 40, align: 'right' });
      if (cfg.showPricesToDoctor !== false) {
        doc.text(`${toNum(item.unitDoctorPrice).toFixed(2)}`, 405, y, { width: 65, align: 'right' });
        doc.text(`${toNum(item.lineDoctorTotal).toFixed(2)}`, 475, y, { width: 72, align: 'right' });
      }
      y = Math.max(doc.y, y + 14) + 6;
      doc.moveTo(42, y - 3).lineTo(553, y - 3).strokeColor('#E2E8F0').stroke();
    }

    // Totals
    if (cfg.showPricesToDoctor !== false) {
      y += 10;
      const autoP = toNum(order.autoDoctorPrice || order.totalDoctorPrice);
      const discAmt = toNum(order.discountAmount);
      const surAmt = toNum(order.surchargeAmount);
      if (order.isManualTotalPrice || discAmt > 0 || surAmt > 0) {
        const parts = [`По прайсу: ${autoP.toFixed(2)} ${order.currency}`];
        if (discAmt > 0) parts.push(`Знижка: -${discAmt.toFixed(2)}`);
        if (surAmt > 0) parts.push(`Націнка: +${surAmt.toFixed(2)}`);
        if (order.isManualTotalPrice) parts.push('Ручна сума');
        doc.font(regularFont).fontSize(9).fillColor('#64748B').text(parts.join('  |  '), 160, y, {
          align: 'right',
          width: 388,
        });
        y += 14;
      }
      doc.font(boldFont).fontSize(12).fillColor('#0F172A').text(
        `ЗАГАЛЬНА ВАРТІСТЬ: ${toNum(order.totalDoctorPrice).toFixed(2)} ${order.currency}`,
        300,
        y,
        { align: 'right', width: 248 },
      );
      y += 18;
      doc.font(regularFont).fontSize(9.5).fillColor('#475569').text(
        `Оплачено: ${toNum(order.paidAmount).toFixed(2)} ${order.currency}  |  До сплати: ${round2(Math.max(0, toNum(order.totalDoctorPrice) - toNum(order.paidAmount))).toFixed(2)} ${order.currency}`,
        220,
        y,
        { align: 'right', width: 328 },
      );
    }

    if (order.comment) {
      y += 28;
      doc.font(boldFont).fontSize(10).fillColor('#0F172A').text('Коментар:', 42, y);
      doc.font(regularFont).fontSize(9.5).fillColor('#334155').text(order.comment, 42, y + 14, { width: 510 });
      y = doc.y + 12;
    }

    if (cfg.footerNote) {
      y += 16;
      doc.font(regularFont).fontSize(8.5).fillColor('#64748B').text(cfg.footerNote, 42, y, { width: 510 });
    }

    if (cfg.showSignatures !== false) {
      const sigY = Math.max(doc.y + 36, 700);
      doc.font(regularFont).fontSize(9.5).fillColor('#0F172A');
      doc.text('Здав (лабораторія): _______________________', 42, sigY);
      doc.text('Прийняв (лікар): _______________________', 320, sigY);
    }

    const buffer = await this.collectPdfBuffer(doc);
    return { buffer, filename: `Order_${order.orderNumber}.pdf` };
  }

  async generatePayslipPdf(auth: AuthContext, memberId: string): Promise<{ buffer: Buffer; filename: string }> {
    const [member, lab] = await Promise.all([
      this.prisma.laboratoryMember.findFirst({
        where: { id: memberId, laboratoryId: auth.laboratoryId },
        include: {
          user: true,
          role: true,
          salaryAccruals: {
            include: { order: { select: { orderNumber: true, patientName: true } } },
            orderBy: { createdAt: 'desc' },
            take: 60,
          },
          salaryPayouts: { orderBy: { paidAt: 'desc' }, take: 40 },
        },
      }),
      this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } }),
    ]);

    if (!member || !lab) throw new NotFoundException('Співробітника не знайдено');

    const { doc, regularFont, boldFont } = this.createPdf();
    doc.font(boldFont).fontSize(16).fillColor('#0F172A').text(lab.name, 42, 42);
    doc.font(boldFont).fontSize(13).fillColor('#0D9488').text('РОЗРАХУНКОВИЙ ЛИСТ СПІВРОБІТНИКА', 42, 68);
    doc.font(regularFont).fontSize(10).fillColor('#334155');
    doc.text(`Співробітник: ${member.user.fullName} (${member.position || member.role.name})`, 42, 92);
    doc.text(`Дата формування: ${new Date().toLocaleDateString('uk-UA')}`, 42, 108);

    const totalAccrued = round2(member.salaryAccruals.reduce((s, a) => s + toNum(a.amount), 0));
    const totalPaid = round2(member.salaryPayouts.reduce((s, p) => s + toNum(p.amount), 0));
    const balance = round2(totalAccrued - totalPaid);

    let y = 135;
    doc.rect(42, y, 511, 34).fill('#F0FDFA');
    doc.font(boldFont).fontSize(10).fillColor('#0F172A');
    doc.text(`Нараховано: ${totalAccrued.toFixed(2)} ${lab.defaultCurrency}`, 52, y + 11);
    doc.text(`Виплачено: ${totalPaid.toFixed(2)} ${lab.defaultCurrency}`, 225, y + 11);
    doc.fillColor('#0D9488').text(`До виплати: ${balance.toFixed(2)} ${lab.defaultCurrency}`, 395, y + 11);

    y += 52;
    doc.font(boldFont).fontSize(11).fillColor('#0F172A').text('Нарахування:', 42, y);
    y += 18;
    doc.font(regularFont).fontSize(9).fillColor('#334155');
    for (const acc of member.salaryAccruals.slice(0, 25)) {
      doc.text(acc.createdAt.toLocaleDateString('uk-UA'), 42, y, { width: 70 });
      doc.text(acc.description || acc.kind, 118, y, { width: 320 });
      doc.text(`${toNum(acc.amount).toFixed(2)} ${lab.defaultCurrency}`, 445, y, { width: 105, align: 'right' });
      y += 16;
    }

    y += 14;
    doc.font(boldFont).fontSize(11).fillColor('#0F172A').text('Виплати та аванси:', 42, y);
    y += 18;
    doc.font(regularFont).fontSize(9).fillColor('#334155');
    for (const p of member.salaryPayouts.slice(0, 15)) {
      doc.text(p.paidAt.toLocaleDateString('uk-UA'), 42, y, { width: 70 });
      doc.text(`${p.kind} (${p.paymentMethod}) ${p.comment || ''}`, 118, y, { width: 320 });
      doc.text(`${toNum(p.amount).toFixed(2)} ${p.currency}`, 445, y, { width: 105, align: 'right' });
      y += 16;
    }

    const buffer = await this.collectPdfBuffer(doc);
    return { buffer, filename: `Payslip_${member.user.login}.pdf` };
  }

  async generateFinancePdf(auth: AuthContext, from?: string, to?: string): Promise<{ buffer: Buffer; filename: string }> {
    const [lab, summary] = await Promise.all([
      this.prisma.laboratory.findUnique({ where: { id: auth.laboratoryId } }),
      this.finance.getSummary(auth.laboratoryId, { from, to }),
    ]);
    if (!lab) throw new NotFoundException('Laboratory not found');

    const { doc, regularFont, boldFont } = this.createPdf();
    doc.font(boldFont).fontSize(16).fillColor('#0F172A').text(lab.name, 42, 42);
    doc.font(boldFont).fontSize(13).fillColor('#0D9488').text('ФІНАНСОВИЙ ЗВІТ ЛАБОРАТОРІЇ (P&L ТА КАСА)', 42, 68);
    doc.font(regularFont).fontSize(9.5).fillColor('#475569').text(
      `Дата формування: ${new Date().toLocaleDateString('uk-UA')} • Валюта: ${lab.defaultCurrency}`,
      42,
      88,
    );

    const rows = [
      ['1. Нарахована виручка по нарядах', summary.accruedRevenue],
      ['2. Нарахована зарплата техніків (собівартість робіт)', summary.accruedTechCost],
      ['3. Себестоимость матеріалів у нарядах', summary.accruedMaterialCost],
      ['4. Операційні витрати лабораторії', summary.labExpensesTotal],
      ['5. Чистий нарахований прибуток (P&L)', summary.accruedNetProfit],
      ['6. Фактично надійшло грошей від лікарів (Каса +)', summary.actualCashIn],
      ['7. Фактично виплачено співробітникам (Каса -)', summary.actualPayrollOut],
      ['8. Чистий грошовий потік (Cash Flow)', summary.actualCashNetFlow],
      ['9. Загальний борг лікарів лабораторії (Дебіторка)', summary.doctorDebtTotal],
      ['10. Борг лабораторії перед техніками (Кредиторка ЗП)', summary.technicianPayableTotal],
    ];

    let y = 122;
    for (const [label, value] of rows) {
      doc.rect(42, y, 511, 24).fill(y % 48 === 0 ? '#F8FAFC' : '#FFFFFF');
      doc.font(regularFont).fontSize(10).fillColor('#0F172A').text(String(label), 52, y + 6, { width: 350 });
      doc.font(boldFont).text(`${Number(value).toFixed(2)} ${lab.defaultCurrency}`, 405, y + 6, { width: 138, align: 'right' });
      y += 26;
    }

    const buffer = await this.collectPdfBuffer(doc);
    return { buffer, filename: `Financial_Report_${new Date().toISOString().slice(0, 10)}.pdf` };
  }

  async exportOrdersExcel(auth: AuthContext): Promise<{ buffer: Buffer; filename: string }> {
    const orders = await this.prisma.order.findMany({
      where: { laboratoryId: auth.laboratoryId, deletedAt: null },
      include: {
        doctor: true,
        technician: { include: { user: true } },
        status: true,
        items: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Наряди');
    ws.columns = [
      { header: '№ Наряду', key: 'num', width: 16 },
      { header: 'Дата видачі', key: 'issued', width: 14 },
      { header: 'Дедлайн', key: 'due', width: 14 },
      { header: 'Статус', key: 'status', width: 18 },
      { header: 'Пріоритет', key: 'priority', width: 12 },
      { header: 'Лікар', key: 'doctor', width: 26 },
      { header: 'Пацієнт', key: 'patient', width: 26 },
      { header: 'Технік', key: 'tech', width: 22 },
      { header: 'Роботи', key: 'works', width: 38 },
      { header: 'Авторозрахунок', key: 'autoPrice', width: 16 },
      { header: 'Вартість лікаря', key: 'docPrice', width: 16 },
      { header: 'Оплата техніку', key: 'techPay', width: 16 },
      { header: 'Матеріали', key: 'matCost', width: 14 },
      { header: 'Прибуток лаб.', key: 'profit', width: 16 },
      { header: 'Оплачено', key: 'paid', width: 14 },
    ];
    ws.getRow(1).font = { bold: true };

    for (const o of orders) {
      ws.addRow({
        num: o.orderNumber,
        issued: (o.issuedDate || o.createdAt).toISOString().slice(0, 10),
        due: o.dueDate.toISOString().slice(0, 10),
        status: o.status.name,
        priority: o.priority,
        doctor: o.doctor.fullName,
        patient: o.patientName,
        tech: o.technician?.user.fullName || '',
        works: o.items.map((i) => `${i.titleSnapshot} x${toNum(i.quantity)}`).join('; '),
        autoPrice: toNum(o.autoDoctorPrice || o.totalDoctorPrice),
        docPrice: toNum(o.totalDoctorPrice),
        techPay: toNum(o.totalTechPay),
        matCost: toNum(o.totalMaterialCost),
        profit: toNum(o.labProfit),
        paid: toNum(o.paidAmount),
      });
    }

    const arrayBuf = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      filename: `DA_Lab_Orders_${new Date().toISOString().slice(0, 10)}.xlsx`,
    };
  }

  async exportFinanceExcel(auth: AuthContext): Promise<{ buffer: Buffer; filename: string }> {
    const [summary, payments, expenses] = await Promise.all([
      this.finance.getSummary(auth.laboratoryId, {}),
      this.finance.listPayments(auth.laboratoryId, {}),
      this.finance.listExpenses(auth.laboratoryId, {}),
    ]);

    const wb = new ExcelJS.Workbook();
    const s1 = wb.addWorksheet('Зведення');
    s1.columns = [
      { header: 'Показник', key: 'metric', width: 42 },
      { header: 'Сума', key: 'val', width: 18 },
    ];
    s1.getRow(1).font = { bold: true };
    s1.addRows([
      { metric: 'Нарахована виручка', val: summary.accruedRevenue },
      { metric: 'Нарахована ЗП техніків', val: summary.accruedTechCost },
      { metric: 'Собівартість матеріалів', val: summary.accruedMaterialCost },
      { metric: 'Операційні витрати', val: summary.labExpensesTotal },
      { metric: 'Чистий нарахований прибуток', val: summary.accruedNetProfit },
      { metric: 'Фактично отримано грошей', val: summary.actualCashIn },
      { metric: 'Фактично виплачено співробітникам', val: summary.actualPayrollOut },
      { metric: 'Борг лікарів (Дебіторка)', val: summary.doctorDebtTotal },
      { metric: 'Борг лабораторії технікам', val: summary.technicianPayableTotal },
    ]);

    const s2 = wb.addWorksheet('Оплати лікарів');
    s2.columns = [
      { header: 'Дата', key: 'date', width: 14 },
      { header: 'Лікар', key: 'doctor', width: 26 },
      { header: 'Наряд', key: 'order', width: 16 },
      { header: 'Тип', key: 'kind', width: 14 },
      { header: 'Спосіб', key: 'method', width: 14 },
      { header: 'Сума', key: 'amount', width: 14 },
      { header: 'Коментар', key: 'comment', width: 32 },
    ];
    s2.getRow(1).font = { bold: true };
    for (const p of payments) {
      s2.addRow({
        date: new Date(p.paidAt).toISOString().slice(0, 10),
        doctor: p.doctor.fullName,
        order: p.order?.orderNumber || 'Аванс/загальний',
        kind: p.kind,
        method: p.paymentMethod,
        amount: p.amount,
        comment: p.comment || '',
      });
    }

    const s3 = wb.addWorksheet('Витрати');
    s3.columns = [
      { header: 'Дата', key: 'date', width: 14 },
      { header: 'Категорія', key: 'cat', width: 18 },
      { header: 'Назва', key: 'title', width: 32 },
      { header: 'Постачальник', key: 'supplier', width: 24 },
      { header: 'Сума', key: 'amount', width: 14 },
    ];
    s3.getRow(1).font = { bold: true };
    for (const e of expenses) {
      s3.addRow({
        date: new Date(e.expenseDate).toISOString().slice(0, 10),
        cat: e.category,
        title: e.title,
        supplier: e.supplier || '',
        amount: e.amount,
      });
    }

    const arrayBuf = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      filename: `DA_Lab_Finance_${new Date().toISOString().slice(0, 10)}.xlsx`,
    };
  }
}
