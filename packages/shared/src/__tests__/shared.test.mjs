import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderPricing,
  evaluateSafeFormula,
  formatToothCode,
  getSegmentTeeth,
  resolvePermissions,
  PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
} from '../../dist/index.mjs';

describe('Formula Engine & Pricing Calculations', () => {
  it('keeps doctor price, technician pay, material cost independent and calculates lab profit accurately', () => {
    const res = calculateOrderPricing(
      [
        {
          workItemId: 'mk-1',
          categoryId: 'cat-mk',
          quantity: 1,
          teethCount: 1,
          baseDoctorPrice: 1000,
          baseTechPay: 350,
          baseMaterialCost: 150,
        },
      ],
      [],
      { priority: 'normal' },
    );

    assert.equal(res.totalDoctorPrice, 1000);
    assert.equal(res.totalTechPay, 350);
    assert.equal(res.totalMaterialCost, 150);
    assert.equal(res.labProfit, 500);
  });

  it('applies urgency +20% surcharge rule and fixed category tech rate rule', () => {
    const res = calculateOrderPricing(
      [
        {
          workItemId: 'zirc-1',
          categoryId: 'cat-zirc',
          quantity: 2,
          teethCount: 2,
          baseDoctorPrice: 2200,
          baseTechPay: 450,
          baseMaterialCost: 300,
        },
      ],
      [
        {
          id: 'r1',
          name: 'Zirconia fixed tech rate 500',
          scope: 'ITEM_TECH_PAY',
          priority: 1,
          isActive: true,
          conditions: { categoryId: 'cat-zirc' },
          actionType: 'SET_FIXED',
          value: 500,
        },
        {
          id: 'r2',
          name: 'Urgency +20% doctor price',
          scope: 'ORDER_DOCTOR_TOTAL',
          priority: 10,
          isActive: true,
          conditions: { isUrgent: true },
          actionType: 'ADD_PERCENT',
          value: 20,
        },
      ],
      { priority: 'urgent' },
    );

    assert.equal(res.totalDoctorPrice, 5280);
    assert.equal(res.totalTechPay, 1000);
    assert.equal(res.totalMaterialCost, 600);
    assert.equal(res.labProfit, 3680);
    assert.equal(res.orderLevelRules.length, 1);
  });

  it('evaluates safe mathematical expressions with ternary and functions', () => {
    const val = evaluateSafeFormula('doctor_price * 0.35 + (is_urgent ? 150 : 0)', {
      doctor_price: 1000,
      is_urgent: 1,
    });
    assert.equal(val, 500);
  });

  it('respects manual price override on a specific order item without changing catalog', () => {
    const res = calculateOrderPricing(
      [
        {
          workItemId: 'mk-1',
          categoryId: 'cat-mk',
          quantity: 3,
          teethCount: 3,
          baseDoctorPrice: 1000,
          baseTechPay: 350,
          baseMaterialCost: 150,
          manualDoctorPrice: 850,
        },
      ],
      [],
      { priority: 'normal' },
    );
    assert.equal(res.totalDoctorPrice, 2550);
    assert.equal(res.totalTechPay, 1050);
    assert.equal(res.labProfit, 1050);
  });
});

describe('Tooth Numbering & Segments', () => {
  it('converts FDI to Universal and Palmer correctly', () => {
    assert.equal(formatToothCode('18', 'UNIVERSAL'), '1');
    assert.equal(formatToothCode('11', 'UNIVERSAL'), '8');
    assert.equal(formatToothCode('21', 'UNIVERSAL'), '9');
    assert.equal(formatToothCode('48', 'UNIVERSAL'), '32');
    assert.equal(formatToothCode('11', 'PALMER'), '1┘');
    assert.equal(getSegmentTeeth('upper_jaw', 'permanent').length, 16);
    assert.equal(getSegmentTeeth('upper_front', 'permanent').length, 6);
    assert.equal(getSegmentTeeth('lower_jaw', 'primary').length, 10);
  });
});

describe('RBAC Permission Resolution', () => {
  it('applies per-user grant and revoke overrides cleanly', () => {
    const perms = resolvePermissions(DEFAULT_ROLE_PERMISSIONS.TECHNICIAN, {
      grant: [PERMISSIONS.ORDERS_CREATE],
      revoke: [PERMISSIONS.DOCUMENTS_PRINT],
    });
    assert.equal(perms.has(PERMISSIONS.ORDERS_CREATE), true);
    assert.equal(perms.has(PERMISSIONS.DOCUMENTS_PRINT), false);
    assert.equal(perms.has(PERMISSIONS.ORDERS_EXPORT), false);
  });
});
