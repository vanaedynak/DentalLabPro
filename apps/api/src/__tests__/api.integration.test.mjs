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
  let techToken = '';
  let doctorToken = '';
  let createdOrderId = '';
  let legacyOrderId = '';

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

  it('does not let doctors or technicians widen their scope through query filters', async () => {
    const all = await req('/orders', { token: ownerToken });
    const ownDocs = await req('/orders', { token: doctorToken });
    const ownDoctorIds = new Set(ownDocs.json.map((o) => o.doctorId));
    const foreign = all.json.find((o) => o.doctorId && !ownDoctorIds.has(o.doctorId));
    assert.ok(foreign, 'seed data has an order of another doctor');

    const sneaky = await req(`/orders?doctorId=${foreign.doctorId}`, { token: doctorToken });
    assert.equal(sneaky.status, 200);
    assert.equal(sneaky.json.length, 0, 'doctor must not list other doctors orders');

    const direct = await req(`/orders/${foreign.id}`, { token: doctorToken });
    assert.equal(direct.status, 403);

    const comment = await req(`/orders/${foreign.id}/comments`, {
      method: 'POST',
      token: doctorToken,
      body: { body: 'should be rejected' },
    });
    assert.equal(comment.status, 403, 'doctor must not comment on other doctors orders');

    const media = await req(`/media?entityType=order&entityId=${foreign.id}`, { token: doctorToken });
    assert.equal(media.status, 403, 'doctor must not list files of other doctors orders');

    const techOwn = await req('/orders', { token: techToken });
    const techIds = new Set(techOwn.json.map((o) => o.id));
    const otherTech = all.json.find((o) => !techIds.has(o.id));
    if (otherTech?.technicianId) {
      const widened = await req(`/orders?technicianId=${otherTech.technicianId}`, { token: techToken });
      assert.ok(widened.json.every((o) => techIds.has(o.id)), 'technician sees only own orders');
    }
  });

  it('serves uploaded files only to logged-in users', async () => {
    const origin = BASE.replace(/\/api$/, '');
    const anon = await fetch(`${origin}/uploads/does-not-matter.jpg`);
    assert.equal(anon.status, 401);
    const authed = await fetch(`${origin}/uploads/does-not-matter.jpg`, {
      headers: { Cookie: `dl_media=${encodeURIComponent(ownerToken)}` },
    });
    assert.equal(authed.status, 404, 'authorised request reaches the static handler');
  });

  it('saves names on the order, preserves bridge roles and stores dentures without teeth', async () => {
    const [doctors, employees, statuses] = await Promise.all([
      req('/doctors', { token: ownerToken }),
      req('/employees', { token: ownerToken }),
      req('/orders/statuses', { token: ownerToken }),
    ]);
    const doctor = doctors.json[0];
    const technician = employees.json.find((employee) => employee.user.login === 'tech1');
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

    const firstNameOnly = await req('/orders', {
      method: 'POST',
      token: ownerToken,
      body: {
        doctorId: doctor.id,
        patientFirstName: 'Олена',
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

  after(async () => {
    for (const id of [createdOrderId, legacyOrderId].filter(Boolean)) {
      const result = await req(`/orders/${id}`, { method: 'DELETE', token: ownerToken });
      assert.equal(result.status, 200);
    }
  });
});
