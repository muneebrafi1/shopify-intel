import { describe, expect, it, vi } from 'vitest';
import {
  applyStoreDisplayNames,
  brandTitleFromDomain,
  categoryDisplayName,
  displayDomain,
  displayThemeName,
  isInternalThemeName,
  splitCompoundLabel,
  storeDisplayName,
  tidyStoreSubtitle,
} from '../../src/lib/format.ts';

// The rules are tested with two corrections of our own: which real stores have one changes with the
// data, and a corrected name skips the rules (quality.test.ts checks the real file).
vi.mock('../../data/curation/store-names.json', () => ({
  default: { names: { 'pehr.com': 'Pehr', 'livemomentous.com': 'Momentous' } },
}));

describe('storeDisplayName', () => {
  it('drops what page titles add to a brand', () => {
    expect(storeDisplayName('Antler® Luggage Official Store', 'antler.co.uk')).toBe(
      'Antler Luggage',
    );
    expect(storeDisplayName('JSAUX GAMING® Online Store', 'jsaux.com')).toBe('JSAUX GAMING');
    expect(storeDisplayName('Filling Pieces® Official Webshop', 'fillingpieces.com')).toBe(
      'Filling Pieces',
    );
    expect(storeDisplayName('Baseus Official', 'baseus.com')).toBe('Baseus');
    expect(storeDisplayName('The Frankie Shop', 'thefrankieshop.com')).toBe('The Frankie Shop');
    // A tagline scraped as the name is corrected by hand (data/curation/store-names.json).
    expect(storeDisplayName('Organic Baby & Toddler Clothes', 'pehr.com')).toBe('Pehr');
  });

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
    expect(storeDisplayName(null, 'livemomentous.com')).toBe('Momentous');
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
    expect(payload.data.items[0]!.display_name).toBe('Aura Frames');
    expect(payload.data.items[1]!.display_name).toBe('Paloma Wool');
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

describe('displayThemeName', () => {
  it('hides release, branch, and version-led deploy names', () => {
    expect(displayThemeName({ rawName: 'release/1.45.1' })).toBe('Custom theme');
    expect(displayThemeName({ rawName: 'iron-heart-superco/main-ci' })).toBe('Custom theme');
    expect(displayThemeName({ rawName: 'nootrotheme/master' })).toBe('Custom theme');
    expect(displayThemeName({ rawName: 'secretlab-store/store/us' })).toBe('Custom theme');
    expect(displayThemeName({ rawName: '1.8.4 - UK Specific' })).toBe('Custom theme');
    expect(displayThemeName({ rawName: 'shopify/shopify' })).toBe('Custom theme');
    expect(displayThemeName({ rawName: 'GIFT GUIDE + MINI | NZ-Deploy-Nov-18' })).toBe(
      'Custom theme',
    );
    expect(displayThemeName({ rawName: 'cultiver-usa/2026-Master - Living & Easter Dining' })).toBe(
      'Custom theme',
    );
    expect(displayThemeName({ rawName: 'thread/main | BOGO Wallets v10' })).toBe('Custom theme');
    expect(displayThemeName({ rawName: 'Eytys | Private Boot Sale Hero | Review 27 Nov' })).toBe(
      'Custom theme',
    );
    expect(isInternalThemeName('BURGA_THEME/v2/expansion/ROW-CONTEXT')).toBe(true);
  });

  it('prefers the official theme name even when the deploy label is messy', () => {
    expect(displayThemeName({ officialName: 'Dawn', rawName: 'theme-palomawool/main-dawn' })).toBe(
      'Dawn',
    );
    expect(
      displayThemeName({ officialName: 'Prestige', rawName: 'flamingo-estate-web/master' }),
    ).toBe('Prestige');
  });

  it('hides a custom-theme deploy label and keeps a real third-party name', () => {
    expect(
      displayThemeName({ rawName: 'Jade Trau 2025 | OPTIMIZATION | Webinopoly', isCustom: true }),
    ).toBe('Custom theme');
    expect(displayThemeName({ rawName: 'Luxe', isCustom: false })).toBe('Luxe');
    expect(displayThemeName({ rawName: 'Palo Alto' })).toBe('Palo Alto');
    expect(displayThemeName({ rawName: 'Pipeline' })).toBe('Pipeline');
    expect(displayThemeName({ rawName: 'on/Sight Base Theme' })).toBe('on/Sight Base Theme');
    expect(displayThemeName({ rawName: 'Masterbuilt 2021' })).toBe('Masterbuilt 2021');
    expect(tidyStoreSubtitle('release/1.45.1 theme · 4 apps')).toBe('Custom theme, 4 apps');
    expect(tidyStoreSubtitle('Prestige theme, 1 app')).toBe('Prestige theme, 1 app');
  });
});
