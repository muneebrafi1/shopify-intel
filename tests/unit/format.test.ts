import { describe, expect, it } from 'vitest';
import {
  applyStoreDisplayNames,
  brandTitleFromDomain,
  displayDomain,
  storeDisplayName,
} from '../../src/lib/format.ts';

describe('storeDisplayName', () => {
  it('keeps a real store name', () => {
    expect(storeDisplayName('Paloma Wool', 'palomawool.com')).toBe('Paloma Wool');
    expect(storeDisplayName('UPPERCASE', 'uppercasemagazine.com')).toBe('UPPERCASE');
  });

  it('keeps stylized brands that include the TLD', () => {
    expect(storeDisplayName('Nuts.com', 'nuts.com')).toBe('Nuts.com');
    expect(storeDisplayName('RAGS.com', 'rags.com')).toBe('RAGS.com');
  });

  it('derives a brand-style title when the name is missing or is the raw domain', () => {
    expect(storeDisplayName(null, 'auraframes.com')).toBe('Auraframes');
    expect(storeDisplayName('auraframes.com', 'auraframes.com')).toBe('Auraframes');
    expect(storeDisplayName('varley.com', 'varley.com')).toBe('Varley');
    expect(storeDisplayName('', 'domum-design.com')).toBe('Domum Design');
    expect(storeDisplayName(null, 'magicspoon.com')).toBe('Magicspoon');
    expect(storeDisplayName('molco.com.sg', 'molco.com.sg')).toBe('Molco');
  });

  it('strips a leading www and the public suffix', () => {
    expect(brandTitleFromDomain('www.heydry.de')).toBe('Heydry');
    expect(displayDomain('https://www.youngla.com/')).toBe('youngla.com');
  });

  it('retitles store refs inside a cached payload', () => {
    const payload = {
      data: {
        items: [
          { domain: 'auraframes.com', name: 'auraframes.com', display_name: 'auraframes.com' },
          { domain: 'palomawool.com', name: 'Paloma Wool', display_name: 'Paloma Wool' },
        ],
      },
    };
    applyStoreDisplayNames(payload);
    expect(payload.data.items[0].display_name).toBe('Auraframes');
    expect(payload.data.items[1].display_name).toBe('Paloma Wool');
  });
});
