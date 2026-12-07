export type RuleScope =
  | 'ITEM_DOCTOR_PRICE'
  | 'ITEM_TECH_PAY'
  | 'ITEM_MATERIAL_COST'
  | 'ORDER_DOCTOR_TOTAL'
  | 'ORDER_TECH_TOTAL';

export type RuleActionType =
  | 'SET_FIXED'
  | 'ADD_FIXED'
  | 'ADD_PERCENT'
  | 'MULTIPLY'
  | 'EXPRESSION';

export interface RuleConditions {
  categoryId?: string | null;
  workItemId?: string | null;
  priority?: ('low' | 'normal' | 'high' | 'urgent')[] | null;
  doctorId?: string | null;
  technicianId?: string | null;
  minQuantity?: number | null;
  maxQuantity?: number | null;
  minTeethCount?: number | null;
  isUrgent?: boolean | null;
  isWeekend?: boolean | null;
}

export interface CalculationRuleInput {
  id: string;
  name: string;
  scope: RuleScope;
  priority: number;
  isActive: boolean;
  conditions: RuleConditions;
  actionType: RuleActionType;
  value: number;
  formulaExpression?: string | null;
}

export interface OrderItemPricingInput {
  workItemId: string;
  categoryId?: string | null;
  quantity: number;
  teethCount: number;
  baseDoctorPrice: number;
  baseTechPay: number;
  baseMaterialCost: number;
  doctorOverridePrice?: number | null;
  doctorDiscountPct?: number | null;
  techOverrideType?: 'fixed' | 'percent' | null;
  techOverrideValue?: number | null;
  manualDoctorPrice?: number | null;
  manualTechPay?: number | null;
  manualMaterialCost?: number | null;
}

export type PriceAdjustmentType = 'none' | 'percent' | 'fixed';

export interface OrderPricingContext {
  priority: 'low' | 'normal' | 'high' | 'urgent';
  doctorId?: string | null;
  technicianId?: string | null;
  doctorDefaultDiscountPct?: number;
  isWeekend?: boolean;
  discountType?: PriceAdjustmentType;
  discountValue?: number;
  surchargeType?: PriceAdjustmentType;
  surchargeValue?: number;
  manualTotalPrice?: number | null;
}

export interface AppliedRuleTrace {
  ruleId: string;
  ruleName: string;
  scope: RuleScope;
  actionType: RuleActionType;
  before: number;
  after: number;
  delta: number;
}

export interface CalculatedOrderItem {
  workItemId: string;
  quantity: number;
  unitDoctorPrice: number;
  unitTechPay: number;
  unitMaterialCost: number;
  lineDoctorTotal: number;
  lineTechTotal: number;
  lineMaterialTotal: number;
  lineLabProfit: number;
  appliedRules: AppliedRuleTrace[];
}

export interface CalculatedOrderSummary {
  items: CalculatedOrderItem[];
  subtotalDoctorPrice: number;
  subtotalTechPay: number;
  subtotalMaterialCost: number;
  autoDoctorPrice: number;
  discountAmount: number;
  surchargeAmount: number;
  isManualTotalPrice: boolean;
  totalDoctorPrice: number;
  totalTechPay: number;
  totalMaterialCost: number;
  labProfit: number;
  orderLevelRules: AppliedRuleTrace[];
}

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Safe recursive-descent math expression evaluator.
 * Supports: numbers, identifiers, + - * / ( ), comparisons (> < >= <= == !=), ternary (cond ? a : b), min/max/round.
 * Zero eval() / new Function() usage.
 */
type TokenType = 'NUM' | 'IDENT' | 'OP' | 'LPAREN' | 'RPAREN' | 'QMARK' | 'COLON' | 'COMMA' | 'EOF';
interface Token {
  type: TokenType;
  value: string;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        num += expr[i++];
      }
      tokens.push({ type: 'NUM', value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        id += expr[i++];
      }
      tokens.push({ type: 'IDENT', value: id });
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '==' || two === '!=') {
      tokens.push({ type: 'OP', value: two });
      i += 2;
      continue;
    }
    if ('+-*/><'.includes(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: ch });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ch });
      i++;
      continue;
    }
    if (ch === '?') {
      tokens.push({ type: 'QMARK', value: ch });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'COLON', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'COMMA', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character in formula: "${ch}"`);
  }
  tokens.push({ type: 'EOF', value: '' });
  return tokens;
}

export function evaluateSafeFormula(
  expression: string,
  variables: Record<string, number>,
): number {
  const trimmed = expression.trim();
  if (!trimmed) return 0;
  const tokens = tokenize(trimmed);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseTernary(): number {
    const cond = parseComparison();
    if (peek().type === 'QMARK') {
      consume();
      const truthy = parseTernary();
      if (peek().type !== 'COLON') throw new Error('Expected ":" in ternary expression');
      consume();
      const falsy = parseTernary();
      return cond !== 0 ? truthy : falsy;
    }
    return cond;
  }

  function parseComparison(): number {
    let left = parseAdditive();
    while (
      peek().type === 'OP' &&
      ['>', '<', '>=', '<=', '==', '!='].includes(peek().value)
    ) {
      const op = consume().value;
      const right = parseAdditive();
      switch (op) {
        case '>': left = left > right ? 1 : 0; break;
        case '<': left = left < right ? 1 : 0; break;
        case '>=': left = left >= right ? 1 : 0; break;
        case '<=': left = left <= right ? 1 : 0; break;
        case '==': left = left === right ? 1 : 0; break;
        case '!=': left = left !== right ? 1 : 0; break;
      }
    }
    return left;
  }

  function parseAdditive(): number {
    let left = parseMultiplicative();
    while (peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMultiplicative();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMultiplicative(): number {
    let left = parseUnary();
    while (peek().type === 'OP' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '/') {
        left = right === 0 ? 0 : left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    if (peek().type === 'OP' && peek().value === '-') {
      consume();
      return -parseUnary();
    }
    if (peek().type === 'OP' && peek().value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const t = peek();
    if (t.type === 'NUM') {
      consume();
      const parsed = Number(t.value);
      if (Number.isNaN(parsed)) throw new Error(`Invalid number "${t.value}"`);
      return parsed;
    }
    if (t.type === 'IDENT') {
      consume();
      const name = t.value;
      if (peek().type === 'LPAREN') {
        consume();
        const args: number[] = [];
        if (peek().type !== 'RPAREN') {
          args.push(parseTernary());
          while (peek().type === 'COMMA') {
            consume();
            args.push(parseTernary());
          }
        }
        if (peek().type !== 'RPAREN') throw new Error(`Expected ")" after function ${name}`);
        consume();
        if (name === 'min') return Math.min(...args);
        if (name === 'max') return Math.max(...args);
        if (name === 'round') return Math.round(args[0] ?? 0);
        if (name === 'abs') return Math.abs(args[0] ?? 0);
        throw new Error(`Unknown function "${name}"`);
      }
      if (name === 'true') return 1;
      if (name === 'false') return 0;
      if (name in variables) return variables[name];
      throw new Error(`Unknown variable "${name}"`);
    }
    if (t.type === 'LPAREN') {
      consume();
      const val = parseTernary();
      if (peek().type !== 'RPAREN') throw new Error('Expected ")"');
      consume();
      return val;
    }
    throw new Error(`Unexpected token "${t.value || t.type}"`);
  }

  const result = parseTernary();
  if (peek().type !== 'EOF') {
    throw new Error(`Unexpected trailing token "${peek().value}"`);
  }
  return result;
}

function matchesConditions(
  cond: RuleConditions | null | undefined,
  ctx: {
    categoryId?: string | null;
    workItemId?: string | null;
    priority: 'low' | 'normal' | 'high' | 'urgent';
    doctorId?: string | null;
    technicianId?: string | null;
    quantity: number;
    teethCount: number;
    isWeekend: boolean;
  },
): boolean {
  if (!cond) return true;
  if (cond.categoryId && cond.categoryId !== ctx.categoryId) return false;
  if (cond.workItemId && cond.workItemId !== ctx.workItemId) return false;
  if (cond.doctorId && cond.doctorId !== ctx.doctorId) return false;
  if (cond.technicianId && cond.technicianId !== ctx.technicianId) return false;
  if (cond.priority && cond.priority.length > 0 && !cond.priority.includes(ctx.priority)) {
    return false;
  }
  if (cond.isUrgent === true && ctx.priority !== 'urgent') return false;
  if (cond.isUrgent === false && ctx.priority === 'urgent') return false;
  if (cond.isWeekend === true && !ctx.isWeekend) return false;
  if (cond.minQuantity != null && ctx.quantity < cond.minQuantity) return false;
  if (cond.maxQuantity != null && ctx.quantity > cond.maxQuantity) return false;
  if (cond.minTeethCount != null && ctx.teethCount < cond.minTeethCount) return false;
  return true;
}

function applyRuleAction(
  current: number,
  rule: CalculationRuleInput,
  vars: Record<string, number>,
): number {
  switch (rule.actionType) {
    case 'SET_FIXED':
      return roundMoney(rule.value);
    case 'ADD_FIXED':
      return roundMoney(current + rule.value);
    case 'ADD_PERCENT':
      return roundMoney(current * (1 + rule.value / 100));
    case 'MULTIPLY':
      return roundMoney(current * rule.value);
    case 'EXPRESSION':
      if (!rule.formulaExpression) return current;
      return roundMoney(
        evaluateSafeFormula(rule.formulaExpression, { ...vars, current }),
      );
    default:
      return current;
  }
}

export function calculateOrderPricing(
  items: OrderItemPricingInput[],
  rules: CalculationRuleInput[],
  context: OrderPricingContext,
): CalculatedOrderSummary {
  const activeRules = [...rules]
    .filter((r) => r.isActive)
    .sort((a, b) => a.priority - b.priority);

  const isWeekend = Boolean(context.isWeekend);
  const isUrgentNum = context.priority === 'urgent' ? 1 : 0;

  const calculatedItems: CalculatedOrderItem[] = items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const teethCount = Math.max(0, Number(item.teethCount) || 0);
    const appliedRules: AppliedRuleTrace[] = [];

    // 1. Base Doctor Price (with optional Doctor individual override or discount)
    let unitDoctorPrice = Number(item.baseDoctorPrice) || 0;
    if (item.doctorOverridePrice != null) {
      unitDoctorPrice = Number(item.doctorOverridePrice);
    } else if (item.doctorDiscountPct != null && item.doctorDiscountPct !== 0) {
      unitDoctorPrice = roundMoney(unitDoctorPrice * (1 - item.doctorDiscountPct / 100));
    } else if (context.doctorDefaultDiscountPct && context.doctorDefaultDiscountPct !== 0) {
      unitDoctorPrice = roundMoney(
        unitDoctorPrice * (1 - context.doctorDefaultDiscountPct / 100),
      );
    }

    // 2. Base Technician Pay (independent from Doctor Price unless % override specified)
    let unitTechPay = Number(item.baseTechPay) || 0;
    if (item.techOverrideType === 'fixed' && item.techOverrideValue != null) {
      unitTechPay = Number(item.techOverrideValue);
    } else if (item.techOverrideType === 'percent' && item.techOverrideValue != null) {
      unitTechPay = roundMoney((unitDoctorPrice * Number(item.techOverrideValue)) / 100);
    }

    // 3. Base Material Cost
    let unitMaterialCost = Number(item.baseMaterialCost) || 0;

    // 4. Apply item-scoped rules (unless manual price override locked the field)
    const condCtx = {
      categoryId: item.categoryId,
      workItemId: item.workItemId,
      priority: context.priority,
      doctorId: context.doctorId,
      technicianId: context.technicianId,
      quantity: qty,
      teethCount,
      isWeekend,
    };

    for (const rule of activeRules) {
      if (
        rule.scope !== 'ITEM_DOCTOR_PRICE' &&
        rule.scope !== 'ITEM_TECH_PAY' &&
        rule.scope !== 'ITEM_MATERIAL_COST'
      ) {
        continue;
      }
      if (!matchesConditions(rule.conditions, condCtx)) continue;

      const vars = {
        base_doctor_price: item.baseDoctorPrice,
        base_tech_pay: item.baseTechPay,
        doctor_price: unitDoctorPrice,
        tech_pay: unitTechPay,
        material_cost: unitMaterialCost,
        qty,
        teeth_count: teethCount,
        is_urgent: isUrgentNum,
        is_weekend: isWeekend ? 1 : 0,
      };

      if (rule.scope === 'ITEM_DOCTOR_PRICE' && item.manualDoctorPrice == null) {
        const before = unitDoctorPrice;
        const after = Math.max(0, applyRuleAction(before, rule, vars));
        unitDoctorPrice = after;
        appliedRules.push({
          ruleId: rule.id,
          ruleName: rule.name,
          scope: rule.scope,
          actionType: rule.actionType,
          before,
          after,
          delta: roundMoney(after - before),
        });
      } else if (rule.scope === 'ITEM_TECH_PAY' && item.manualTechPay == null) {
        const before = unitTechPay;
        const after = Math.max(0, applyRuleAction(before, rule, vars));
        unitTechPay = after;
        appliedRules.push({
          ruleId: rule.id,
          ruleName: rule.name,
          scope: rule.scope,
          actionType: rule.actionType,
          before,
          after,
          delta: roundMoney(after - before),
        });
      } else if (rule.scope === 'ITEM_MATERIAL_COST' && item.manualMaterialCost == null) {
        const before = unitMaterialCost;
        const after = Math.max(0, applyRuleAction(before, rule, vars));
        unitMaterialCost = after;
        appliedRules.push({
          ruleId: rule.id,
          ruleName: rule.name,
          scope: rule.scope,
          actionType: rule.actionType,
          before,
          after,
          delta: roundMoney(after - before),
        });
      }
    }

    // Manual overrides take absolute precedence for the specific order item
    if (item.manualDoctorPrice != null) unitDoctorPrice = roundMoney(item.manualDoctorPrice);
    if (item.manualTechPay != null) unitTechPay = roundMoney(item.manualTechPay);
    if (item.manualMaterialCost != null) unitMaterialCost = roundMoney(item.manualMaterialCost);

    const lineDoctorTotal = roundMoney(unitDoctorPrice * qty);
    const lineTechTotal = roundMoney(unitTechPay * qty);
    const lineMaterialTotal = roundMoney(unitMaterialCost * qty);
    const lineLabProfit = roundMoney(lineDoctorTotal - lineTechTotal - lineMaterialTotal);

    return {
      workItemId: item.workItemId,
      quantity: qty,
      unitDoctorPrice: roundMoney(unitDoctorPrice),
      unitTechPay: roundMoney(unitTechPay),
      unitMaterialCost: roundMoney(unitMaterialCost),
      lineDoctorTotal,
      lineTechTotal,
      lineMaterialTotal,
      lineLabProfit,
      appliedRules,
    };
  });

  const subtotalDoctorPrice = roundMoney(
    calculatedItems.reduce((acc, it) => acc + it.lineDoctorTotal, 0),
  );
  const subtotalTechPay = roundMoney(
    calculatedItems.reduce((acc, it) => acc + it.lineTechTotal, 0),
  );
  const subtotalMaterialCost = roundMoney(
    calculatedItems.reduce((acc, it) => acc + it.lineMaterialTotal, 0),
  );

  let totalDoctorPrice = subtotalDoctorPrice;
  let totalTechPay = subtotalTechPay;
  const totalMaterialCost = subtotalMaterialCost;
  const orderLevelRules: AppliedRuleTrace[] = [];

  const totalQty = calculatedItems.reduce((acc, it) => acc + it.quantity, 0);
  const totalTeeth = items.reduce((acc, it) => acc + (Number(it.teethCount) || 0), 0);

  for (const rule of activeRules) {
    if (rule.scope !== 'ORDER_DOCTOR_TOTAL' && rule.scope !== 'ORDER_TECH_TOTAL') {
      continue;
    }
    const ok = matchesConditions(rule.conditions, {
      priority: context.priority,
      doctorId: context.doctorId,
      technicianId: context.technicianId,
      quantity: totalQty,
      teethCount: totalTeeth,
      isWeekend,
    });
    if (!ok) continue;

    const vars = {
      subtotal_doctor: subtotalDoctorPrice,
      subtotal_tech: subtotalTechPay,
      doctor_total: totalDoctorPrice,
      tech_total: totalTechPay,
      material_cost: totalMaterialCost,
      qty: totalQty,
      teeth_count: totalTeeth,
      is_urgent: isUrgentNum,
      is_weekend: isWeekend ? 1 : 0,
    };

    if (rule.scope === 'ORDER_DOCTOR_TOTAL') {
      const before = totalDoctorPrice;
      const after = Math.max(0, applyRuleAction(before, rule, vars));
      totalDoctorPrice = after;
      orderLevelRules.push({
        ruleId: rule.id,
        ruleName: rule.name,
        scope: rule.scope,
        actionType: rule.actionType,
        before,
        after,
        delta: roundMoney(after - before),
      });
    } else if (rule.scope === 'ORDER_TECH_TOTAL') {
      const before = totalTechPay;
      const after = Math.max(0, applyRuleAction(before, rule, vars));
      totalTechPay = after;
      orderLevelRules.push({
        ruleId: rule.id,
        ruleName: rule.name,
        scope: rule.scope,
        actionType: rule.actionType,
        before,
        after,
        delta: roundMoney(after - before),
      });
    }
  }

  const autoDoctorPrice = roundMoney(totalDoctorPrice);

  let discountAmount = 0;
  const dVal = Math.max(0, Number(context.discountValue) || 0);
  if (context.discountType === 'percent' && dVal > 0) {
    discountAmount = roundMoney((autoDoctorPrice * Math.min(100, dVal)) / 100);
  } else if (context.discountType === 'fixed' && dVal > 0) {
    discountAmount = roundMoney(dVal);
  }

  let surchargeAmount = 0;
  const sVal = Math.max(0, Number(context.surchargeValue) || 0);
  if (context.surchargeType === 'percent' && sVal > 0) {
    surchargeAmount = roundMoney((autoDoctorPrice * sVal) / 100);
  } else if (context.surchargeType === 'fixed' && sVal > 0) {
    surchargeAmount = roundMoney(sVal);
  }

  let finalDoctorPrice = roundMoney(Math.max(0, autoDoctorPrice - discountAmount + surchargeAmount));
  let isManualTotalPrice = false;
  if (
    context.manualTotalPrice !== undefined &&
    context.manualTotalPrice !== null &&
    Number.isFinite(Number(context.manualTotalPrice))
  ) {
    finalDoctorPrice = roundMoney(Math.max(0, Number(context.manualTotalPrice)));
    isManualTotalPrice = true;
  }

  const labProfit = roundMoney(finalDoctorPrice - totalTechPay - totalMaterialCost);

  return {
    items: calculatedItems,
    subtotalDoctorPrice,
    subtotalTechPay,
    subtotalMaterialCost,
    autoDoctorPrice,
    discountAmount,
    surchargeAmount,
    isManualTotalPrice,
    totalDoctorPrice: finalDoctorPrice,
    totalTechPay: roundMoney(totalTechPay),
    totalMaterialCost: roundMoney(totalMaterialCost),
    labProfit,
    orderLevelRules,
  };
}
