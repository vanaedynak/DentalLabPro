import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';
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
  ) {}

  async listTemplates(laboratoryId: string) {
    return this.prisma.documentTemplate.findMany({
      where: { laboratoryId },
      orderBy: [{ type: 'asc' }, { isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async createTemplate(auth: AuthContext, body: any) {
    if (!body.name?.trim() || !body.type) {
      throw new BadRequestException('Вкажіть назву й тип шаблону');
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
    if (!existing) throw new NotFoundException('Шаблон не знайдено');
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

    // Works Table (per construction with manual technician pay, no auto-pricing)
    doc.font(boldFont).fontSize(11).fillColor('#0F172A').text('Перелік робіт та конструкцій:', 42, y);
    y += 18;

    doc.rect(42, y, 511, 22).fill('#F1F5F9');
    doc.font(boldFont).fontSize(9).fillColor('#0F172A');
    doc.text('Конструкція / Робота', 48, y + 6, { width: 230 });
    doc.text('Зуби та ролі', 282, y + 6, { width: 170 });
    if (cfg.showTechPay) {
      doc.text('Оплата техніку', 456, y + 6, { width: 92, align: 'right' });
    }
    y += 26;

    doc.font(regularFont).fontSize(9).fillColor('#1E293B');
    for (const item of order.items) {
      const meta = (item.metadataJson && typeof item.metadataJson === 'object' ? item.metadataJson : {}) as any;
      const teethDetail = Array.isArray(meta.teeth) && meta.teeth.length > 0
        ? meta.teeth
            .map((t: any) => `${t.toothCode} (${t.workTypeName}${t.roleName ? `, ${t.roleName}` : ''})`)
            .join('; ')
        : Array.isArray(item.toothCodesJson)
          ? (item.toothCodesJson as string[]).join(', ')
          : '';
      const manualPay = meta.manualTechPay != null ? toNum(meta.manualTechPay) : toNum(item.lineTechTotal);
      doc.text(item.titleSnapshot, 48, y, { width: 230 });
      doc.text(teethDetail || '—', 282, y, { width: 170 });
      if (cfg.showTechPay) {
        doc.text(manualPay > 0 ? `${manualPay.toFixed(0)} ${order.currency}` : '—', 456, y, {
          width: 92,
          align: 'right',
        });
      }
      y = Math.max(doc.y, y + 14) + 6;
      doc.moveTo(42, y - 3).lineTo(553, y - 3).strokeColor('#E2E8F0').stroke();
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
      { header: 'Конструкції та оплата техніку', key: 'works', width: 52 },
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
        works: o.items
          .map((i) => {
            const pay = toNum(i.lineTechTotal);
            const teeth = Array.isArray(i.toothCodesJson) ? (i.toothCodesJson as string[]).join(',') : '';
            return `${i.titleSnapshot}${teeth ? ` [${teeth}]` : ''}${pay > 0 ? ` — ${pay} ${o.currency}` : ''}`;
          })
          .join('; '),
      });
    }

    const arrayBuf = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      filename: `DA_Lab_Orders_${new Date().toISOString().slice(0, 10)}.xlsx`,
    };
  }
}
