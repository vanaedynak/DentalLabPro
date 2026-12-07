import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE = 'http://localhost:4000/api';

async function req(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text, headers: res.headers };
}

describe('DentalLab PRO — Full API, Financial & RBAC Integration Suite', () => {
  let ownerToken = '';
  let techToken = '';
  let doctorToken = '';
  let createdOrderId = '';
  let createdPaymentId = '';

  it('authenticates Owner, Technician, and Doctor accounts cleanly', async () => {
    const owner = await req('/auth/login', {
      method: 'POST',
      body: { identifier: 'owner', password: 'Owner123!' },
    });
    assert.equal(owner.status, 201);
    assert.ok(owner.json.accessToken);
    assert.equal(owner.json.activeMembership.roleCode, 'OWNER');
    ownerToken = owner.json.accessToken;

    const tech = await req('/auth/login', {
      method: 'POST',
      body: { identifier: 'tech1', password: 'Tech123!' },
    });
    assert.equal(tech.status, 201);
    assert.equal(tech.json.activeMembership.roleCode, 'TECHNICIAN');
    techToken = tech.json.accessToken;

    const doc = await req('/auth/login', {
      method: 'POST',
      body: { identifier: 'doctor1', password: 'Doctor123!' },
    });
    assert.equal(doc.status, 201);
    assert.equal(doc.json.activeMembership.roleCode, 'DOCTOR');
    doctorToken = doc.json.accessToken;
  });

  it('strictly enforces RBAC: blocks Technician and Doctor from Finance & Settings & hides lab profit', async () => {
    const techFin = await req('/finance/summary', { token: techToken });
    assert.equal(techFin.status, 403);

    const docFin = await req('/finance/summary', { token: doctorToken });
    assert.equal(docFin.status, 403);

    const techBackups = await req('/backups', { token: techToken });
    assert.equal(techBackups.status, 403);

    const techOrders = await req('/orders', { token: techToken });
    assert.equal(techOrders.status, 200);
    assert.ok(techOrders.json.length > 0);
    for (const o of techOrders.json) {
      assert.equal(o.labProfit, null, 'Technician must not see labProfit');
      assert.equal(o.totalDoctorPrice, null, 'Technician must not see doctor price');
      assert.ok(typeof o.totalTechPay === 'number', 'Technician sees own tech pay');
    }

    const docOrders = await req('/orders', { token: doctorToken });
    assert.equal(docOrders.status, 200);
    for (const o of docOrders.json) {
      assert.equal(o.labProfit, null, 'Doctor must not see labProfit');
      assert.equal(o.totalTechPay, null, 'Doctor must not see tech pay');
      assert.ok(typeof o.totalDoctorPrice === 'number', 'Doctor sees doctor price');
    }
  });

  it('creates an urgent order with dental formula, applies +20% formula rule, records partial payment, and verifies 5-contour finance math', async () => {
    const [doctorsRes, catalogRes, employeesRes, statusesRes, finBefore] = await Promise.all([
      req('/doctors', { token: ownerToken }),
      req('/catalog', { token: ownerToken }),
      req('/employees', { token: ownerToken }),
      req('/orders/statuses', { token: ownerToken }),
      req('/finance/summary', { token: ownerToken }),
    ]);

    const doctor = doctorsRes.json.find((d) => d.defaultDiscountPct === 0);
    const mkCat = catalogRes.json[0];
    const mkWork = mkCat.workItems.find((w) => w.code === 'MK-01');
    const tech = employeesRes.json.find((e) => e.user.login === 'tech1');
    const readyStatus = statusesRes.json.find((s) => s.code === 'READY');

    assert.ok(doctor && mkWork && tech && readyStatus);

    // Create urgent order with 2x MK-01 (1000 UAH doctor / 350 UAH tech / 150 UAH mat)
    // Rules: +20% urgent doctor -> 2400, +15% urgent tech -> 805, mat -> 300, profit -> 1295
    const createRes = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctor.id,
        patientName: 'Тестовий Пацієнт Інтеграція',
        toothShade: 'A2',
        technicianId: tech.id,
        priority: 'urgent',
        teeth: [
          { toothCode: '11', dentition: 'permanent', state: 'abutment', comment: 'Опора' },
          { toothCode: '21', dentition: 'permanent', state: 'present' },
        ],
        items: [{ workItemId: mkWork.id, quantity: 2, toothCodes: ['11', '21'] }],
      },
    });
    assert.equal(createRes.status, 201);
    const order = createRes.json;
    createdOrderId = order.id;

    assert.equal(order.totalDoctorPrice, 2400);
    assert.equal(order.totalTechPay, 805);
    assert.equal(order.totalMaterialCost, 300);
    assert.equal(order.labProfit, 1295);
    assert.equal(order.teeth.length, 2);

    // Move to READY -> triggers automatic idempotent SalaryAccrual (+805 UAH)
    const statusRes = await req(`/orders/${order.id}/status`, {
      method: 'PATCH',
      token: ownerToken,
      body: { statusId: readyStatus.id },
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json.payrollAccrued, true);

    // Record partial payment of 1000 UAH
    const payRes = await req('/finance/payments', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctor.id,
        orderId: order.id,
        amount: 1000,
        paymentMethod: 'cash',
        kind: 'prepayment',
        comment: 'Integration test partial payment',
      },
    });
    assert.equal(payRes.status, 201);
    createdPaymentId = payRes.json.id;

    const updatedOrder = await req(`/orders/${order.id}`, { token: ownerToken });
    assert.equal(updatedOrder.json.paidAmount, 1000);
    assert.equal(updatedOrder.json.paymentStatus, 'partial');

    // Verify Finance Summary deltas (strict Accrual vs Cash separation!)
    const finAfter = await req('/finance/summary', { token: ownerToken });
    assert.equal(
      Math.round((finAfter.json.accruedRevenue - finBefore.json.accruedRevenue) * 100) / 100,
      2400,
    );
    assert.equal(
      Math.round((finAfter.json.actualCashIn - finBefore.json.actualCashIn) * 100) / 100,
      1000,
    );
    assert.equal(
      Math.round((finAfter.json.doctorDebtTotal - finBefore.json.doctorDebtTotal) * 100) / 100,
      1400,
    );
    assert.equal(
      Math.round((finAfter.json.technicianPayableTotal - finBefore.json.technicianPayableTotal) * 100) / 100,
      805,
    );
  });

  it('generates real Cyrillic PDF order ticket, Excel workbook, and JSON database backup', async () => {
    const pdfRes = await fetch(`${BASE}/documents/orders/${createdOrderId}/pdf`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(pdfRes.status, 200);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdfBuf.length > 5000, 'PDF should embed font and real content');

    const xlsxRes = await fetch(`${BASE}/documents/orders/excel`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(xlsxRes.status, 200);
    const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
    assert.equal(xlsxBuf.subarray(0, 2).toString(), 'PK');

    const backupRes = await req('/backups/create', { method: 'POST', token: ownerToken });
    assert.equal(backupRes.status, 201);
    assert.ok(backupRes.json.fileSize > 1000);
  });

  it('supports manual final order total, discount/surcharge, issuedDate, logs price history, and never mutates base catalog price', async () => {
    const [doctorsRes, catalogRes] = await Promise.all([
      req('/doctors', { token: ownerToken }),
      req('/catalog', { token: ownerToken }),
    ]);
    const doctor = doctorsRes.json.find((d) => d.defaultDiscountPct === 0);
    const mkWork = catalogRes.json[0].workItems.find((w) => w.code === 'MK-01');
    const origCatalogPrice = mkWork.doctorPrice;
    const issuedIso = new Date(Date.now() - 2 * 86400000).toISOString();
    const dueIso = new Date(Date.now() + 4 * 86400000).toISOString();

    // Auto price for 5x MK-01 = 5000 UAH; manually override final total to 4500 UAH
    const created = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctor.id,
        patientName: 'Тест Ручної Суми',
        issuedDate: issuedIso,
        dueDate: dueIso,
        manualTotalPrice: 4500,
        priceAdjustmentReason: 'Узгоджено з лікарем 4500 замість 5000',
        teeth: [{ toothCode: '11', dentition: 'permanent', state: 'present' }],
        items: [{ workItemId: mkWork.id, quantity: 5, toothCodes: ['11', '12', '13', '14', '15'] }],
      },
    });
    assert.equal(created.status, 201);
    const ord = created.json;
    assert.equal(ord.autoDoctorPrice, 5000);
    assert.equal(ord.totalDoctorPrice, 4500);
    assert.equal(ord.isManualTotalPrice, true);
    assert.ok(ord.history.some((h) => h.action === 'PRICE_ADJUSTED'));

    // Verify base catalog price was NOT mutated!
    const catalogAfter = await req('/catalog', { token: ownerToken });
    const mkAfter = catalogAfter.json[0].workItems.find((w) => w.code === 'MK-01');
    assert.equal(mkAfter.doctorPrice, origCatalogPrice);

    // Verify doctor detail endpoint includes this order with full items
    const docDetail = await req(`/doctors/${doctor.id}`, { token: ownerToken });
    assert.equal(docDetail.status, 200);
    const foundOrd = docDetail.json.orders.find((o) => o.id === ord.id);
    assert.ok(foundOrd && foundOrd.totalDoctorPrice === 4500 && foundOrd.items.length === 1);

    // Cleanup synthetic order
    const delRes = await req(`/orders/${ord.id}`, { method: 'DELETE', token: ownerToken });
    assert.equal(delRes.status, 200);
  });

  it('cleans up synthetic integration test payment and order', async () => {
    if (createdPaymentId) {
      const r1 = await req(`/finance/payments/${createdPaymentId}`, {
        method: 'DELETE',
        token: ownerToken,
      });
      assert.equal(r1.status, 200);
    }
    if (createdOrderId) {
      const r2 = await req(`/orders/${createdOrderId}`, {
        method: 'DELETE',
        token: ownerToken,
      });
      assert.equal(r2.status, 200);
    }
  });
});
