/**
 * Sandboxed Recursive-Descent Mathematical Expression Evaluator
 * Zero eval() / Zero Function() / Zero arbitrary JS execution.
 * Supports variable `x`, numeric literals, +, -, *, /, %, ^, parentheses,
 * and safe whitelisted math functions: abs, round, floor, ceil, min, max, sqrt, pow.
 */

type Token =
  | { type: 'NUM'; value: number }
  | { type: 'IDENT'; value: string }
  | { type: 'OP'; value: string }
  | { type: 'LPAREN' }
  | { type: 'RPAREN' }
  | { type: 'COMMA' };

const ALLOWED_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  min: Math.min,
  max: Math.max,
  sqrt: Math.sqrt,
  pow: Math.pow,
};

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
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dotCount++;
        if (dotCount > 1) throw new Error(`Invalid number literal near "${numStr}"`);
        numStr += expr[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid numeric value "${numStr}"`);
      tokens.push({ type: 'NUM', value: val });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i++];
      }
      tokens.push({ type: 'IDENT', value: ident });
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'LPAREN' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'COMMA' });
      i++;
      continue;
    }
    if (['+', '-', '*', '/', '%', '^'].includes(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unsupported character "${ch}" in expression`);
  }

  return tokens;
}

class ExpressionParser {
  private pos = 0;
  constructor(private readonly tokens: Token[], private readonly xVal: number) {}

  parse(): number {
    const result = this.parseAddSub();
    if (this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing token in expression');
    }
    return result;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private parseAddSub(): number {
    let left = this.parseMulDiv();
    while (true) {
      const tok = this.peek();
      if (tok?.type === 'OP' && (tok.value === '+' || tok.value === '-')) {
        this.consume();
        const right = this.parseMulDiv();
        left = tok.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): number {
    let left = this.parsePower();
    while (true) {
      const tok = this.peek();
      if (tok?.type === 'OP' && (tok.value === '*' || tok.value === '/' || tok.value === '%')) {
        this.consume();
        const right = this.parsePower();
        if ((tok.value === '/' || tok.value === '%') && right === 0) {
          throw new Error('Division by zero');
        }
        if (tok.value === '*') left *= right;
        else if (tok.value === '/') left /= right;
        else left %= right;
      } else {
        break;
      }
    }
    return left;
  }

  private parsePower(): number {
    const base = this.parseUnary();
    const tok = this.peek();
    if (tok?.type === 'OP' && tok.value === '^') {
      this.consume();
      const exp = this.parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  private parseUnary(): number {
    const tok = this.peek();
    if (tok?.type === 'OP' && (tok.value === '+' || tok.value === '-')) {
      this.consume();
      const val = this.parseUnary();
      return tok.value === '-' ? -val : val;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number {
    const tok = this.peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'NUM') {
      this.consume();
      return tok.value;
    }

    if (tok.type === 'LPAREN') {
      this.consume();
      const val = this.parseAddSub();
      const close = this.peek();
      if (close?.type !== 'RPAREN') throw new Error('Missing closing parenthesis');
      this.consume();
      return val;
    }

    if (tok.type === 'IDENT') {
      this.consume();
      const next = this.peek();
      if (next?.type === 'LPAREN') {
        const fn = ALLOWED_FUNCTIONS[tok.value];
        if (!fn) throw new Error(`Function "${tok.value}" is not permitted`);
        this.consume(); // '('
        const args: number[] = [];
        if (this.peek()?.type !== 'RPAREN') {
          args.push(this.parseAddSub());
          while (this.peek()?.type === 'COMMA') {
            this.consume();
            args.push(this.parseAddSub());
          }
        }
        if (this.peek()?.type !== 'RPAREN') throw new Error(`Missing closing parenthesis for ${tok.value}()`);
        this.consume();
        return fn(...args);
      }

      if (tok.value === 'x') return this.xVal;
      if (tok.value === 'PI') return Math.PI;
      throw new Error(`Unknown identifier "${tok.value}". Only variable "x" is allowed.`);
    }

    throw new Error('Unexpected syntax in expression');
  }
}

export function validateMathExpression(expr: string): { valid: boolean; error?: string } {
  const trimmed = expr.trim();
  if (!trimmed) return { valid: true };
  if (trimmed.length > 256) return { valid: false, error: 'Expression exceeds 256 character limit' };
  try {
    const tokens = tokenize(trimmed);
    const parser = new ExpressionParser(tokens, 1);
    parser.parse();
    return { valid: true };
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Invalid math expression' };
  }
}

export function safeEvaluateExpression(expr: string, x: number): number {
  const trimmed = expr.trim();
  if (!trimmed) return x;
  const tokens = tokenize(trimmed);
  const parser = new ExpressionParser(tokens, x);
  const result = parser.parse();
  if (!Number.isFinite(result)) {
    throw new Error('Expression evaluated to non-finite result');
  }
  return result;
}
