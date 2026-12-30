import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_API_URL || 'http://localhost:4000/api';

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

describe('DentalLab PRO — orders, documents and access', () => {
  let ownerToken = '';
  let adminToken = '';
  let techToken = '';
  let doctorToken = '';
  let createdOrderId = '';
  let legacyOrderId = '';
  let scenario1OrderId = '';
  let scenario2OrderId = '';
  let tech1Id = '';
  let tech2Id = '';

  it('authenticates Owner, Admin, Technician, and Doctor accounts cleanly', async () => {
    const owner = await req('/auth/login', {
      method: 'POST',
      body: { identifier: 'owner', password: 'Owner123!' },
    });
    assert.equal(owner.status, 201);
    assert.ok(owner.json.accessToken);
    assert.equal(owner.json.activeMembership.roleCode, 'OWNER');
    ownerToken = owner.json.accessToken;

    const admin = await req('/auth/login', {
      method: 'POST',
      body: { identifier: 'admin', password: 'Admin123!' },
    });
    assert.equal(admin.status, 201);
    assert.equal(admin.json.activeMembership.roleCode, 'ADMIN');
    adminToken = admin.json.accessToken;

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

  it('removes retired routes and keeps access checks on production data', async () => {
    for (const path of ['/dashboard', '/patients', '/inventory', '/finance/summary', '/documents/finance/pdf']) {
      const retired = await req(path, { token: ownerToken });
      assert.equal(retired.status, 404, path);
    }

    const techBackups = await req('/backups', { token: techToken });
    assert.equal(techBackups.status, 403);

    const techOrders = await req('/orders', { token: techToken });
    assert.equal(techOrders.status, 200);
    assert.ok(techOrders.json.length > 0);
    for (const o of techOrders.json) {
      assert.equal(o.labProfit, null, 'Technician must not see labProfit');
      assert.equal(o.totalDoctorPrice, null, 'Technician must not see doctor price');
      assert.equal(o.totalTechPay, null);
    }

    assert.ok(techOrders.json.some((order) =>
      order.items.some((item) => typeof item.manualTechPay === 'number')
    ), 'Technician sees pay for assigned work');

    const docOrders = await req('/orders', { token: doctorToken });
    assert.equal(docOrders.status, 200);
    for (const o of docOrders.json) {
      assert.equal(o.labProfit, null, 'Doctor must not see labProfit');
      assert.equal(o.totalTechPay, null, 'Doctor must not see tech pay');
      assert.equal(o.totalDoctorPrice, null);
      assert.ok(o.items.every((item) => item.manualTechPay === null));
    }
  });

  it('saves names on the order, preserves bridge roles and stores dentures without teeth', async () => {
    const [doctors, employees, statuses] = await Promise.all([
      req('/doctors', { token: ownerToken }),
      req('/employees', { token: ownerToken }),
      req('/orders/statuses', { token: ownerToken }),
    ]);
    const doctor = doctors.json[0];
    const technician = employees.json.find((employee) => employee.user.login === 'tech1');
    const technician2 = employees.json.find((employee) => employee.user.login === 'tech2');
    tech1Id = technician?.id || '';
    tech2Id = technician2?.id || '';
    const ready = statuses.json.find((status) => status.code === 'READY');
    assert.ok(doctor && technician && ready);

    const bridgeTeeth = [
      { toothCode: '11', workTypeId: 'mk', workTypeName: 'Металокераміка', role: 'abutment' },
      { toothCode: '12', workTypeId: 'mk', workTypeName: 'Металокераміка', role: 'pontic' },
    ];
    const missingName = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: { doctorId: doctor.id, patientFirstName: '' },
    });
    assert.equal(missingName.status, 400);

    const missingTotalPay = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctor.id,
        patientFirstName: 'Олена',
        items: [{ titleSnapshot: 'Керамічна коронка', toothCodes: ['11'] }],
        toothConnections: [
          { from: '11', to: '12' },
          { from: '12', to: '13' },
          { from: '35', to: '36' },
          { from: '11', to: '41' }, // invalid cross-jaw connection must be filtered out
        ],
      },
    });
    assert.equal(missingTotalPay.status, 201, 'Lab order may omit totalTechPay');
    assert.equal(missingTotalPay.json.totalTechPay, 0);
    assert.deepEqual(missingTotalPay.json.toothConnections, [
      { from: '13', to: '12' },
      { from: '12', to: '11' },
      { from: '35', to: '36' },
    ]);

    // Updating unrelated fields preserves existing toothConnections
    const commentPatch = await req(`/orders/${missingTotalPay.json.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { comment: 'Зберегти зʼєднання', version: missingTotalPay.json.version },
    });
    assert.equal(commentPatch.status, 200, commentPatch.text);
    assert.deepEqual(commentPatch.json.toothConnections, missingTotalPay.json.toothConnections);

    // Explicitly removing one connection persists properly
    const unlinkPatch = await req(`/orders/${missingTotalPay.json.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: {
        toothConnections: [{ from: '12', to: '11' }, { from: '35', to: '36' }],
        version: commentPatch.json.version,
      },
    });
    assert.equal(unlinkPatch.status, 200, unlinkPatch.text);
    assert.deepEqual(unlinkPatch.json.toothConnections, [
      { from: '12', to: '11' },
      { from: '35', to: '36' },
    ]);
    await req(`/orders/${missingTotalPay.json.id}`, { method: 'DELETE', token: ownerToken });

    const firstNameOnly = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctor.id,
        patientFirstName: 'Олена',
        totalTechPay: 300,
        items: [{ titleSnapshot: 'Керамічна коронка', toothCodes: ['11'] }],
      },
    });
    assert.equal(firstNameOnly.status, 201, firstNameOnly.text);
    assert.equal(firstNameOnly.json.patientName, 'Олена');
    assert.equal(firstNameOnly.json.patientLastName, null);
    await req(`/orders/${firstNameOnly.json.id}`, { method: 'DELETE', token: ownerToken });

    const created = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctor.id,
        patientFirstName: '  Марія ',
        patientLastName: ' Коваль ',
        technicianId: technician.id,
        totalTechPay: 600,
        priority: 'urgent',
        teeth: bridgeTeeth.map(({ toothCode, role }) => ({ toothCode, dentition: 'permanent', state: role })),
        items: [
          {
            titleSnapshot: 'Міст №1',
            toothCodes: ['11', '12'],
            manualTechPay: 450,
            metadata: { constructionType: 'bridge', teeth: bridgeTeeth, bridgeNumber: 1 },
          },
          {
            titleSnapshot: 'Повний протез',
            metadata: { constructionType: 'full-denture', teeth: [] },
          },
          {
            titleSnapshot: 'Частковий протез',
            metadata: { constructionType: 'partial-denture', teeth: [] },
          },
        ],
      },
    });
    assert.equal(created.status, 201, created.text);
    const order = created.json;
    createdOrderId = order.id;
    assert.equal(order.patientFirstName, 'Марія');
    assert.equal(order.patientLastName, 'Коваль');
    assert.equal(order.patientName, 'Коваль Марія');
    assert.equal(order.patientId, null);
    assert.equal(order.teeth.length, 2);
    const bridge = order.items.find((item) => item.metadata.constructionType === 'bridge');
    assert.deepEqual(bridge.metadata.teeth, bridgeTeeth);
    assert.equal(bridge.manualTechPay, 450);
    for (const type of ['full-denture', 'partial-denture']) {
      const item = order.items.find((item) => item.metadata.constructionType === type);
      assert.ok(item);
      assert.deepEqual(item.toothCodes, []);
      assert.deepEqual(item.metadata.teeth, []);
      assert.equal(item.quantity, 1);
      assert.equal(item.unit, 'piece');
    }

    const updated = await req(`/orders/${order.id}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { patientLastName: 'Левченко', version: order.version },
    });
    assert.equal(updated.status, 200, updated.text);
    assert.equal(updated.json.patientName, 'Левченко Марія');
    assert.equal(updated.json.items.length, 3);

    const status = await req(`/orders/${order.id}/status`, {
      method: 'PATCH',
      token: ownerToken,
      body: { statusId: ready.id },
    });
    assert.equal(status.status, 200, status.text);
    assert.equal(status.json.payrollAccrued, true);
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

  it('keeps the exact display name on legacy orders edited without a name change', async () => {
    const doctors = await req('/doctors', { token: ownerToken });
    const name = 'Левченко Марія Василівна';
    const created = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctors.json[0].id,
        patientName: name,
        totalTechPay: 250,
        items: [{ titleSnapshot: 'Ремонт конструкції', unit: 'piece' }],
      },
    });
    assert.equal(created.status, 201, created.text);
    legacyOrderId = created.json.id;
    const updated = await req(`/orders/${legacyOrderId}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { comment: 'Оновлена нотатка', version: created.json.version },
    });
    assert.equal(updated.status, 200, updated.text);
    assert.equal(updated.json.patientName, name);
    assert.equal(updated.json.patientFirstName, null);
  });

  it('Scenario 1 & 3: unpaid orders, owner-only payout, history, and double-payout protection', async () => {
    const [doctors, statuses] = await Promise.all([
      req('/doctors', { token: ownerToken }),
      req('/orders/statuses', { token: ownerToken }),
    ]);
    const doctor = doctors.json[0];
    const ready = statuses.json.find((s) => s.code === 'READY');
    assert.ok(doctor && ready);

    // Create order with 2 technicians and exact full payout of 500 UAH (NOT multiplied!)
    const created = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctor.id,
        patientFirstName: 'Сценарій',
        patientLastName: 'Перший',
        technicianIds: [tech1Id, tech2Id].filter(Boolean),
        totalTechPay: 500,
        items: [{ titleSnapshot: 'Металокераміка (зуб 11)', toothCodes: ['11'] }],
      },
    });
    assert.equal(created.status, 201, created.text);
    scenario1OrderId = created.json.id;
    assert.equal(created.json.totalTechPay, 500);
    assert.equal(created.json.techPayoutStatus, 'unpaid');

    // Cannot pay while IN_PROGRESS
    const earlyPay = await req(`/orders/${scenario1OrderId}/payout`, {
      method: 'POST',
      token: ownerToken,
      body: { paymentMethod: 'cash' },
    });
    assert.equal(earlyPay.status, 400);

    // Move to READY -> becomes unpaid ready order
    const markedReady = await req(`/orders/${scenario1OrderId}/status`, {
      method: 'PATCH',
      token: ownerToken,
      body: { statusId: ready.id },
    });
    assert.equal(markedReady.status, 200, markedReady.text);
    assert.equal(markedReady.json.status.isFinal, true);
    assert.equal(markedReady.json.techPayoutStatus, 'unpaid');

    const unpaidList = await req('/orders?techPayoutStatus=unpaid', { token: ownerToken });
    assert.ok(unpaidList.json.some((o) => o.id === scenario1OrderId));

    // Security: Admin, Technician, and Doctor CANNOT pay out orders!
    for (const [label, tok] of [['ADMIN', adminToken], ['TECHNICIAN', techToken], ['DOCTOR', doctorToken]]) {
      const denied = await req(`/orders/${scenario1OrderId}/payout`, {
        method: 'POST',
        token: tok,
        body: { paymentMethod: 'cash' },
      });
      assert.equal(denied.status, 403, `${label} must be forbidden from paying out orders`);
    }

    // Security: Concurrent double payout -> strictly ONE succeeds (201), the other gets 409 Conflict!
    const [p1, p2] = await Promise.all([
      req(`/orders/${scenario1OrderId}/payout`, {
        method: 'POST',
        token: ownerToken,
        body: { paymentMethod: 'cash', comment: 'Виплата тесту' },
      }),
      req(`/orders/${scenario1OrderId}/payout`, {
        method: 'POST',
        token: ownerToken,
        body: { paymentMethod: 'cash', comment: 'Дубль тесту' },
      }),
    ]);
    const codes = [p1.status, p2.status].sort();
    assert.deepEqual(codes, [201, 409], `Expected one 201 and one 409, got ${JSON.stringify(codes)}`);

    // Verify paid order disappears from unpaid, stays in all, and appears in payout history
    const unpaidAfter = await req('/orders?techPayoutStatus=unpaid', { token: ownerToken });
    assert.ok(!unpaidAfter.json.some((o) => o.id === scenario1OrderId));

    const allAfter = await req('/orders', { token: ownerToken });
    const paidOrder = allAfter.json.find((o) => o.id === scenario1OrderId);
    assert.ok(paidOrder);
    assert.equal(paidOrder.techPayoutStatus, 'paid');
    assert.equal(paidOrder.techPaidAmount, 500);

    const history = await req('/orders/payouts/history', { token: ownerToken });
    assert.equal(history.status, 200);
    assert.ok(history.json.items.some((h) => h.orderId === scenario1OrderId && h.amount === 500));

    // Third payout attempt is also rejected
    const triplePay = await req(`/orders/${scenario1OrderId}/payout`, {
      method: 'POST',
      token: ownerToken,
    });
    assert.equal(triplePay.status, 409);
  });

  it('Scenario 2 & 3: doctor order inbox, edit & approve flow, and doctor staff secrecy', async () => {
    // Doctor MUST NOT access /employees or /documents/payslip or see lab employees in /search
    const docEmployees = await req('/employees', { token: doctorToken });
    assert.equal(docEmployees.status, 403, 'Doctor must not list lab employees');
    if (tech1Id) {
      const docEmpDetail = await req(`/employees/${tech1Id}`, { token: doctorToken });
      assert.equal(docEmpDetail.status, 403, 'Doctor must not view employee details');
      const docPayslip = await req(`/documents/payslip/${tech1Id}/pdf`, { token: doctorToken });
      assert.equal(docPayslip.status, 403, 'Doctor must not download employee payslip');
    }
    const docSearch = await req('/search?q=Бондаренко', { token: doctorToken });
    assert.equal(docSearch.status, 200);
    assert.deepEqual(docSearch.json.employees, [], 'Doctor search must never return lab employees');

    // Doctor submits order (without totalTechPay, attempting to sneak technicianId)
    const beforeCount = (await req('/orders/incoming/count', { token: ownerToken })).json.pendingCount;
    const submitted = await req('/orders', {
      method: 'POST',
      token: doctorToken,
      body: {
        patientFirstName: 'Вхідний',
        patientLastName: 'Тест',
        toothShade: 'A2',
        technicianId: tech1Id,
        comment: 'Прохання від лікаря',
        items: [{ titleSnapshot: 'Цирконієва коронка (зуб 21)', toothCodes: ['21'] }],
      },
    });
    assert.equal(submitted.status, 201, submitted.text);
    scenario2OrderId = submitted.json.id;
    assert.equal(submitted.json.approvalStatus, 'pending');
    assert.equal(submitted.json.technicianId, null, 'Doctor cannot assign or see technicians');
    assert.deepEqual(submitted.json.technicians, []);
    assert.equal(submitted.json.totalTechPay, null);

    // Owner sees it in incoming inbox & count incremented, NOT in general orders
    const afterCount = (await req('/orders/incoming/count', { token: ownerToken })).json.pendingCount;
    assert.equal(afterCount, beforeCount + 1);

    const incoming = await req('/orders?approvalStatus=pending', { token: ownerToken });
    assert.ok(incoming.json.some((o) => o.id === scenario2OrderId));

    const generalBefore = await req('/orders', { token: ownerToken });
    assert.ok(!generalBefore.json.some((o) => o.id === scenario2OrderId));

    // Lab edits pending order (adds technician, updates shade, leaves totalTechPay optional)
    const edited = await req(`/orders/${scenario2OrderId}`, {
      method: 'PATCH',
      token: ownerToken,
      body: {
        technicianIds: [tech1Id].filter(Boolean),
        toothShade: 'A3',
        comment: 'Перевірено лабораторією',
      },
    });
    assert.equal(edited.status, 200, edited.text);
    assert.equal(edited.json.approvalStatus, 'pending');
    assert.equal(edited.json.toothShade, 'A3');
    assert.equal(edited.json.totalTechPay, 0);

    // Lab approves order WITHOUT totalTechPay -> moves to general orders with IN_PROGRESS status
    const approved = await req(`/orders/${scenario2OrderId}/approve`, {
      method: 'POST',
      token: ownerToken,
      body: {},
    });
    assert.equal(approved.status, 201, approved.text);
    assert.equal(approved.json.approvalStatus, 'approved');
    assert.equal(approved.json.status.code, 'IN_PROGRESS');
    assert.equal(approved.json.toothShade, 'A3');
    assert.equal(approved.json.totalTechPay, 0);
    assert.equal(approved.json.doctorId, submitted.json.doctorId);

    // Double approve returns 409
    const doubleApprove = await req(`/orders/${scenario2OrderId}/approve`, {
      method: 'POST',
      token: ownerToken,
      body: { totalTechPay: 750 },
    });
    assert.equal(doubleApprove.status, 409);

    // Can still set totalTechPay later after approval (field remains editable & optional)
    const pricedLater = await req(`/orders/${scenario2OrderId}`, {
      method: 'PATCH',
      token: ownerToken,
      body: { totalTechPay: 750 },
    });
    assert.equal(pricedLater.status, 200, pricedLater.text);
    assert.equal(pricedLater.json.totalTechPay, 750);

    // Verify it left incoming and joined general orders
    const incomingAfter = await req('/orders?approvalStatus=pending', { token: ownerToken });
    assert.ok(!incomingAfter.json.some((o) => o.id === scenario2OrderId));
    const generalAfter = await req('/orders', { token: ownerToken });
    assert.ok(generalAfter.json.some((o) => o.id === scenario2OrderId));

    // Verify Doctor viewing the approved order still CANNOT see technician or tech pay
    const docView = await req(`/orders/${scenario2OrderId}`, { token: doctorToken });
    assert.equal(docView.status, 200);
    assert.equal(docView.json.technician, null);
    assert.deepEqual(docView.json.technicians, []);
    assert.equal(docView.json.totalTechPay, null);
    assert.equal(docView.json.techPayoutStatus, null);
  });

  after(async () => {
    for (const id of [createdOrderId, legacyOrderId, scenario1OrderId, scenario2OrderId].filter(Boolean)) {
      const result = await req(`/orders/${id}`, { method: 'DELETE', token: ownerToken });
      assert.equal(result.status, 200);
    }
  });
});
