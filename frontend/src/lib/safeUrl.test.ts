import { describe, expect, it } from 'vitest';
import { safeExternalUrl, safeReturnUrl } from './safeUrl';

describe('safeUrl', () => {
  it('allows only http and https external URLs', () => {
    expect(safeExternalUrl('https://example.com/tickets?id=1')).toBe('https://example.com/tickets?id=1');
    expect(safeExternalUrl('http://localhost:8080/page')).toBe('http://localhost:8080/page');
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(safeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeExternalUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeExternalUrl('')).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });

  it('allows only relative local return URLs', () => {
    expect(safeReturnUrl('/trips/123')).toBe('/trips/123');
    expect(safeReturnUrl('/admin?tab=users')).toBe('/admin?tab=users');
    expect(safeReturnUrl('//evil.com')).toBe('/');
    expect(safeReturnUrl('/\\evil.com')).toBe('/');
    expect(safeReturnUrl('https://evil.com')).toBe('/');
    expect(safeReturnUrl('javascript:alert(1)')).toBe('/');
    expect(safeReturnUrl(null)).toBe('/');
  });

  it('rejects control characters, backslashes, and whitespace-obfuscated open redirects', () => {
    expect(safeReturnUrl('/\t/evil.com')).toBe('/');
    expect(safeReturnUrl('/\n/evil.com')).toBe('/');
    expect(safeReturnUrl('/\r/evil.com')).toBe('/');
    expect(safeReturnUrl('/\0/evil.com')).toBe('/');
    expect(safeReturnUrl('/\\evil.com')).toBe('/');
    expect(safeReturnUrl('/ /evil.com')).toBe('/');
    expect(safeReturnUrl('/trips/1\r\nSet-Cookie: a=b')).toBe('/');
  });
});
