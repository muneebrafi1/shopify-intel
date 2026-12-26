import { describe, expect, it } from 'vitest';
import { hostAndParents, hostProblem, parseStoreAddress } from '../../src/server/detect/address.ts';

const OWN = ['vitrine.example', '127.0.0.1', 'preview.pages-host.dev'];
const parse = (s: string) => parseStoreAddress(s, OWN);
const host = (s: string) => {
  const r = parse(s);
  return r.ok ? r.host : `(${r.problem})`;
};

describe('parseStoreAddress', () => {
  it('takes a store however people paste it', () => {
    for (const s of [
      'gymshark.com',
      '  GymShark.com ',
      'http://gymshark.com',
      'https://gymshark.com/products/x?variant=1#reviews',
      '//gymshark.com/',
      '“gymshark.com”,',
      '<https://gymshark.com>',
      'view-source:https://gymshark.com/',
      'gymshark.com.',
      'gymshark.com\u200b',
      'https://gymshark.com:443/',
    ])
      expect(host(s), s).toBe('gymshark.com');
    expect(host('https://www.gymshark.com/products/x')).toBe('www.gymshark.com');
    expect(host('uk.shop.brand.co.uk')).toBe('uk.shop.brand.co.uk');
    expect(host('my-store.myshopify.com/admin')).toBe('my-store.myshopify.com');
    expect(host('bücher.de')).toBe('xn--bcher-kva.de');
  });

  it('finds the store behind an admin link', () => {
    expect(host('https://admin.shopify.com/store/my-shop/themes')).toBe('my-shop.myshopify.com');
    expect(host('https://admin.shopify.com/')).toBe('(shopify-site)');
  });

  it('refuses every spelling of an IP address', () => {
    for (const s of [
      '127.0.0.1',
      'http://10.0.0.1/',
      '169.254.169.254/latest/meta-data',
      '2130706433',
      'http://0x7f000001/',
      '0x7f.1',
      '0177.0.0.1',
      '127.1',
      '１２７.０.０.１',
      '[::1]',
      'http://[::ffff:127.0.0.1]/',
      '[fd00::1]',
    ])
      expect(parse(s), s).toMatchObject({ ok: false, problem: 'ip' });
  });

  it('refuses names that are not public sites', () => {
    for (const s of [
      'localhost',
      'localhost.',
      'http://shop.localhost',
      'printer.local',
      'db.internal',
      'metadata.google.internal',
      'store.test',
      'store.example',
      'x.onion',
      '1.0.0.127.in-addr.arpa',
      '127.0.0.1.nip.io',
      '10-0-0-1.sslip.io',
      'app.localtest.me',
    ])
      expect(parse(s), s).toMatchObject({ ok: false, problem: 'private' });
  });

  it('refuses ports, sign-ins, other schemes and this site itself', () => {
    expect(host('brand.com:8080')).toBe('(port)');
    expect(host('http://brand.com:22/')).toBe('(port)');
    expect(host('https://user:secret@brand.com')).toBe('(credentials)');
    expect(host('https://brand.com@10.0.0.1/')).toBe('(credentials)');
    expect(host('https://brand.com\\@127.0.0.1/')).toBe('brand.com'); // the path, not the host
    for (const s of [
      'ftp://brand.com',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,x',
    ])
      expect(host(s), s).toBe('(scheme)');
    expect(host('vitrine.example')).toBe('(private)');
    expect(host('a.preview.pages-host.dev')).toBe('(own-site)');
  });

  it('says what is wrong with the rest', () => {
    expect(host('')).toBe('(empty)');
    expect(host('   ')).toBe('(empty)');
    expect(host('gymshark')).toBe('(no-ending)');
    expect(host('gym shark.com')).toBe('(not-an-address)');
    expect(host('gymshark,com')).toBe('(no-ending)');
    expect(host('gym_shark.com')).toBe('(not-an-address)');
    expect(host('-bad-.com')).toBe('(not-an-address)');
    expect(host('brand.c')).toBe('(not-an-address)');
    expect(host(`${'a'.repeat(3000)}.com`)).toBe('(too-long)');
    expect(host('https://www.instagram.com/gymshark')).toBe('(other-platform)');
    expect(host('themes.shopify.com/themes/dawn')).toBe('(shopify-site)');
    expect(parse('info@brand.com')).toEqual({ ok: false, problem: 'email', hint: 'brand.com' });
  });
});

describe('hostProblem and hostAndParents', () => {
  it('judges redirect targets by the same rules', () => {
    expect(hostProblem('www.brand.com', OWN)).toBeNull();
    expect(hostProblem('192.168.0.1', OWN)).toBe('ip');
    expect(hostProblem('fileserver', OWN)).toBe('no-ending');
    expect(hostProblem('preview.pages-host.dev', OWN)).toBe('own-site');
  });

  it('lists the host and its parents', () => {
    expect(hostAndParents('www.shop.brand.com')).toEqual(['shop.brand.com', 'brand.com']);
    expect(hostAndParents('brand.com')).toEqual(['brand.com']);
  });
});
