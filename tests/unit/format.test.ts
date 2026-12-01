import { describe, expect, it } from 'vitest';
import {
  applyStoreDisplayNames,
  brandTitleFromDomain,
  categoryDisplayName,
  displayDomain,
  splitCompoundLabel,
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
    expect(storeDisplayName(null, 'auraframes.com')).toBe('Aura Frames');
    expect(storeDisplayName('auraframes.com', 'auraframes.com')).toBe('Aura Frames');
    expect(storeDisplayName('varley.com', 'varley.com')).toBe('Varley');
    expect(storeDisplayName('', 'domum-design.com')).toBe('Domum Design');
    expect(storeDisplayName(null, 'magicspoon.com')).toBe('Magic Spoon');
    expect(storeDisplayName(null, 'beamminerals.com')).toBe('Beam Minerals');
    expect(storeDisplayName(null, 'vitalproteins.com')).toBe('Vital Proteins');
    expect(storeDisplayName(null, 'livemomentous.com')).toBe('Live Momentous');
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
    expect(payload.data.items[0].display_name).toBe('Aura Frames');
    expect(payload.data.items[1].display_name).toBe('Paloma Wool');
  });

  it('splits concatenated domain labels only when every part is a known word', () => {
    expect(splitCompoundLabel('magicspoon')).toEqual(['magic', 'spoon']);
    expect(splitCompoundLabel('beamminerals')).toEqual(['beam', 'minerals']);
    expect(splitCompoundLabel('varley')).toEqual(['varley']);
  });

  it('formats a category slug as a display name', () => {
    expect(categoryDisplayName('toys-and-hobbies')).toBe('Toys & hobbies');
    expect(categoryDisplayName('Apparel')).toBe('Apparel');
    expect(categoryDisplayName('Home & garden')).toBe('Home & garden');
    expect(categoryDisplayName(null)).toBeNull();
  });
});
