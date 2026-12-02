import { describe, expect, it } from 'vitest';
import { redact } from '../src/redact.js';

const JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';

describe('redact', () => {
  it('masque les clés imbriquées et les tableaux', () => {
    const input = {
      user: { password: 'p', name: 'ada' },
      items: [{ api_key: 'k' }, { note: 'ok' }],
    };

    expect(redact(input)).toEqual({
      user: { password: '[REDACTED]', name: 'ada' },
      items: [{ api_key: '[REDACTED]' }, { note: 'ok' }],
    });
    expect(input.user.password).toBe('p');
    expect(input.items[0]?.api_key).toBe('k');
  });

  it('ignore la casse des clés par défaut', () => {
    expect(
      redact({
        Password: 'a',
        TOKEN: 'b',
        ApiKey: 'c',
        'Set-Cookie': 'd',
      }),
    ).toEqual({
      Password: '[REDACTED]',
      TOKEN: '[REDACTED]',
      ApiKey: '[REDACTED]',
      'Set-Cookie': '[REDACTED]',
    });
  });

  it('ajoute les clés personnalisées sans retirer les clés par défaut', () => {
    expect(redact({ ssn: '123', password: 'p' }, { keys: ['SSN'] })).toEqual({
      ssn: '[REDACTED]',
      password: '[REDACTED]',
    });
  });

  it('masque Bearer, un JWT et une carte dans une chaîne', () => {
    const card = '4111 1111 1111 1111';
    const input = `login Bearer super-secret then ${JWT} and ${card}`;
    const result = redact(input);

    expect(result).not.toContain('super-secret');
    expect(result).not.toContain(JWT);
    expect(result).not.toContain('4111');
    expect(result.match(/\[REDACTED\]/g)).toHaveLength(3);
  });

  it('laisse une suite de chiffres qui échoue à Luhn', () => {
    expect(redact('ref 4242424242424243')).toBe('ref 4242424242424243');
  });

  it('supporte une référence circulaire sans boucler', () => {
    const input: { password: string; self?: unknown } = { password: 'p' };
    input.self = input;

    const result = redact(input);

    expect(result.password).toBe('[REDACTED]');
    expect(result.self).toBe(result);
    expect(input.password).toBe('p');
    expect(input.self).toBe(input);
  });

  it('ne masque rien quand enabled est false', () => {
    const input = { password: 'p', note: `Bearer secret ${JWT}` };

    expect(redact(input, { enabled: false })).toBe(input);
  });

  it('utilise le texte de remplacement configuré', () => {
    expect(redact({ otp: '000111' }, { replacement: '***' })).toEqual({
      otp: '***',
    });
  });
});
