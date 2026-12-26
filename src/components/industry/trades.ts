/**
 * What each line of business needs from a theme, written by hand: features theme makers publish on
 * the Shopify Theme Store (the `item` names are theirs), each with the reason it matters for that
 * trade. No figures here: the pages add which themes have a feature and how many stores run an app
 * for the same job. Only the features where themes differ make a good list.
 */

interface Feature {
  /** On the page: "Gift wrapping". */
  label: string;
  /** Inside a sentence: "a size chart", "gift wrapping". */
  phrase: string;
  /** The app category stores turn to when the theme does not have it. */
  job?: string;
}

export const FEATURES = {
  'Size chart': { label: 'Size chart', phrase: 'a size chart', job: 'product-options-and-sizing' },
  'Combined listing': { label: 'Combined listings', phrase: 'combined listings' },
  'Swatch filters': {
    label: 'Color swatches in filters',
    phrase: 'swatches in filters',
    job: 'search-and-merchandising',
  },
  Lookbooks: { label: 'Lookbooks', phrase: 'lookbooks' },
  'Image hotspot': { label: 'Products tagged in photos', phrase: 'products tagged in photos' },
  'Quick view': { label: 'Quick view', phrase: 'quick view' },
  'Back-in-stock alert': {
    label: 'Back in stock alert',
    phrase: 'back in stock alerts',
    job: 'wishlist-and-back-in-stock',
  },
  'Sticky cart': { label: 'Sticky cart button', phrase: 'a sticky cart button' },
  'Shipping/delivery information': {
    label: 'Delivery information',
    phrase: 'delivery information',
  },
  'Product tabs': { label: 'Tabs on the product page', phrase: 'product tabs' },
  'Pre-order': { label: 'Pre-order', phrase: 'pre-orders' },
  Breadcrumbs: { label: 'Breadcrumbs', phrase: 'breadcrumbs' },
  'Ingredients or nutritional information': {
    label: 'Ingredients or nutrition',
    phrase: 'an ingredients block',
  },
  'Quantity pricing': {
    label: 'Quantity pricing',
    phrase: 'quantity pricing',
    job: 'upsell-and-bundles',
  },
  'Age verifier': { label: 'Age check', phrase: 'an age check' },
  'Gift wrapping': { label: 'Gift wrapping', phrase: 'gift wrapping' },
  'Usage information': { label: 'How to use it', phrase: 'a how-to-use block' },
  'Before/after image slider': {
    label: 'Before and after slider',
    phrase: 'a before and after slider',
  },
  'Trust badges': { label: 'Trust badges', phrase: 'trust badges', job: 'popups-and-social-proof' },
  'Press coverage': { label: 'Press quotes', phrase: 'press quotes' },
  'Image zoom': { label: 'Image zoom', phrase: 'image zoom' },
  'Product videos': { label: 'Product videos', phrase: 'product videos', job: 'video-and-ugc' },
  'Stock counter': { label: 'Stock counter', phrase: 'a stock counter' },
  'Cross-selling': { label: 'Cross-selling', phrase: 'cross-selling', job: 'upsell-and-bundles' },
  'FAQ page': { label: 'FAQ page', phrase: 'an FAQ page' },
} as const satisfies Record<string, Feature>;
export type FeatureItem = keyof typeof FEATURES;
export const feature = (item: FeatureItem): Feature => FEATURES[item];

export interface Need {
  item: FeatureItem;
  why: string;
}
const needs = (...list: [FeatureItem, string][]): Need[] =>
  list.map(([item, why]) => ({ item, why }));

/** Industry slug → what to check a theme for, the most telling first. */
export const NEEDS: Readonly<Record<string, readonly Need[]>> = {
  apparel: needs(
    [
      'Size chart',
      'Fit is the first question about anything you wear. It belongs next to the size buttons.',
    ],
    [
      'Combined listing',
      'One shirt in nine colors can be nine products on one page, each with its own photos.',
    ],
    [
      'Back-in-stock alert',
      'The common sizes sell out first. An alert keeps the shopper who missed one.',
    ],
    ['Lookbooks', 'Shows a full outfit, so one visit can sell more than one piece.'],
    ['Image hotspot', 'Lets people tap the jacket in a campaign photo and buy that jacket.'],
    ['Swatch filters', 'Narrows a collection to the colors someone would wear.'],
    ['Quick view', 'Size and price without leaving the collection.'],
  ),
  'home-and-garden': needs(
    ['Image hotspot', 'People buy a room, not a lamp. Tag every piece in the photo of it.'],
    [
      'Shipping/delivery information',
      'Big items raise the question of cost and time before anything else.',
    ],
    ['Pre-order', 'Made-to-order pieces with long lead times can still take the order today.'],
    ['Combined listing', 'The same sofa in six fabrics reads as one product, not six.'],
    ['Product tabs', 'Dimensions, materials and care stay in reach without a wall of text.'],
    ['Breadcrumbs', 'With many rooms and categories, shoppers need a way back up.'],
    ['Lookbooks', 'A styled room gives an idea that a cut-out on white cannot.'],
  ),
  'food-and-drink': needs(
    [
      'Ingredients or nutritional information',
      'Allergies and diets decide the sale. Many countries also ask for the list on the page.',
    ],
    [
      'Quantity pricing',
      'A case of twelve for less than twelve single jars, shown on the product page.',
    ],
    ['Gift wrapping', 'Food and drink are easy gifts. Offer the wrapping in the cart.'],
    ['Age verifier', 'Needed for alcohol, not for tea.'],
    ['Usage information', 'Brewing times, recipes and serving ideas next to the product.'],
    ['Sticky cart', 'Repeat buyers know what they want. Keep the button in view.'],
    ['Cross-selling', 'Suggests the second flavor before checkout.'],
  ),
  beauty: needs(
    [
      'Before/after image slider',
      'The clearest way to show a result, when you have real photos of one.',
    ],
    [
      'Ingredients or nutritional information',
      'Shoppers check for what they avoid before they check the price.',
    ],
    ['Usage information', 'Which step, how much, morning or night: say it on the product page.'],
    ['Swatch filters', 'Shades are easier to pick by color than by name.'],
    ['Back-in-stock alert', 'A shade that is sold out should not end the visit.'],
    ['Trust badges', 'Cruelty-free, vegan or tested: small marks near the button.'],
    ['Press coverage', 'Room for the magazine that recommended you.'],
  ),
  jewelry: needs(
    ['Image zoom', 'Stones, clasps and finishes are small. People look closely before they pay.'],
    ['Gift wrapping', 'Jewelry is often a gift. Offer the box and a note in the cart.'],
    ['Size chart', 'Ring and chain sizes are a guess without one.'],
    ['Pre-order', 'Takes orders for pieces you make once they are sold.'],
    ['Back-in-stock alert', 'Small batches sell out. An alert tells you which ones to make again.'],
    ['Combined listing', 'The same ring in gold and silver on one page, each with its own photos.'],
    ['Lookbooks', 'Shows scale: how a piece sits on a hand or a neck.'],
  ),
  'bags-and-accessories': needs(
    ['Combined listing', 'One bag in five leathers on a single page, each with its own photos.'],
    ['Image hotspot', 'Tag the bag, the belt and the wallet in the same photo.'],
    ['Lookbooks', 'Shows how large a bag is on a person, which a cut-out cannot.'],
    [
      'Gift wrapping',
      'Accessories need no size, which makes them gifts. Offer wrapping in the cart.',
    ],
    ['Back-in-stock alert', 'Tells people when the color they wanted returns.'],
    ['Pre-order', 'Sell the next batch before it lands.'],
    ['Swatch filters', 'Lets shoppers narrow a collection to one color.'],
  ),
  'health-and-wellness': needs(
    [
      'Ingredients or nutritional information',
      'The full label, on the page, before anyone has to ask for it.',
    ],
    ['Usage information', 'How much, how often and with what: the questions your inbox gets.'],
    ['Quantity pricing', 'Three bottles for less per bottle, shown next to the price of one.'],
    ['Trust badges', 'Room for the certificates you hold, near the button.'],
    ['Press coverage', 'Room for what people outside your company wrote about you.'],
    ['Sticky cart', 'Product pages here run long. The button should stay in view.'],
    ['FAQ page', 'One place for the safety and shipping questions.'],
  ),
  'sports-and-outdoors': needs(
    ['Product tabs', 'Weight, material and specifications for people who compare them.'],
    ['Size chart', 'From boots to bikes, the wrong size comes back.'],
    ['Product videos', 'Gear sells better in use than on white.'],
    ['Breadcrumbs', 'Shoppers move between sports and categories. Show them where they are.'],
    ['Pre-order', 'Sell next season’s gear before it arrives.'],
    ['Quantity pricing', 'Teams and clubs buy in numbers.'],
    ['Stock counter', 'Shows honestly how many are left of a size.'],
  ),
  'kids-and-baby': needs(
    ['Size chart', 'Sizes by age differ from brand to brand. Give height and weight.'],
    ['Gift wrapping', 'Baby showers and birthdays: the order often goes to someone else’s child.'],
    ['Combined listing', 'One sleepsuit in twelve prints on a single page.'],
    ['Product tabs', 'Materials, safety and washing in reach of the button.'],
    ['Back-in-stock alert', 'Children outgrow a size while it is sold out. Tell parents early.'],
    ['Swatch filters', 'Lets parents narrow a collection to a color or print.'],
    ['Trust badges', 'Room for the safety and organic certificates you hold.'],
  ),
  footwear: needs(
    ['Size chart', 'The size you print is not the size every foot expects. Show the length.'],
    ['Back-in-stock alert', 'One missing size loses the sale. An alert brings that shopper back.'],
    ['Combined listing', 'Each color as its own product, all on the same page.'],
    ['Image zoom', 'Stitching and soles are what people look for up close.'],
    ['Swatch filters', 'Finds every black pair in one tap.'],
    ['Stock counter', 'Shows when only the last pair of a size is left.'],
    ['Pre-order', 'Sell a release before the boxes arrive.'],
  ),
  'toys-and-hobbies': needs(
    ['Pre-order', 'Collectors commit to a release long before it ships.'],
    ['Gift wrapping', 'Toys are often a gift. Offer the wrapping in the cart.'],
    ['Stock counter', 'Limited runs sell out. Show how many are left.'],
    ['Back-in-stock alert', 'Tells people when the set they missed is back.'],
    ['Product videos', 'Shows how a toy moves or how a kit goes together.'],
    ['Breadcrumbs', 'Ages, themes and series are deep. Shoppers need a way back.'],
    ['Quantity pricing', 'For paints, dice, blocks and anything bought in numbers.'],
  ),
  pets: needs(
    ['Size chart', 'Collars, coats and beds need a neck, a back and a weight.'],
    [
      'Ingredients or nutritional information',
      'Owners read the label on food and treats as closely as their own.',
    ],
    ['Quantity pricing', 'Food and chews get bought in bulk. Show the price per bag.'],
    ['Usage information', 'Feeding amounts by weight, next to the product.'],
    ['Sticky cart', 'Refills are a quick visit. Keep the button in view.'],
    ['Trust badges', 'Room for the food standards you meet.'],
    ['Product videos', 'A dog using it says more than a photo of it.'],
  ),
  activewear: needs(
    ['Size chart', 'Tight clothes leave no room for a wrong size.'],
    ['Combined listing', 'One legging in ten colors on a single page, each on a model.'],
    ['Back-in-stock alert', 'Tells people when their size in that color returns.'],
    ['Image hotspot', 'Sell the top with the shorts from one photo.'],
    ['Swatch filters', 'Lets people narrow a collection to a color.'],
    ['Quick view', 'Checks the sizes left without leaving the collection.'],
    ['Lookbooks', 'Shows a full set, so one visit can sell both halves.'],
  ),
  electronics: needs(
    ['Product tabs', 'Specifications, compatibility and what is in the box, each in its place.'],
    ['Product videos', 'Shows the thing switched on.'],
    ['Pre-order', 'Launches sell before stock lands.'],
    ['Image hotspot', 'Points at the ports and buttons on the photo itself.'],
    ['Combined listing', 'One keyboard in four layouts on a single page.'],
    ['FAQ page', 'Answers setup and warranty questions before they become tickets.'],
    ['Breadcrumbs', 'Helps people move from an accessory to the device it fits.'],
  ),
};

/**
 * Themes we have no profile for that a store can name in its code. Only names we know to be sold or
 * given away, so a store's own project name is never passed off as a theme.
 */
export const OTHER_THEMES: ReadonlySet<string> = new Set(
  [
    'Baseline',
    'Boost',
    'Craft',
    'Debut',
    'Ella',
    'Empire',
    'Expanse',
    'Focal',
    'Local',
    'Lorenza',
    'Motion',
    'Palo Alto',
    'Paper',
    'Pipeline',
    'Reformation',
    'Refresh',
    'Release',
    'Sense',
    'Sleek',
    'Stiletto',
    'Streamline',
    'Turbo',
    'Venue',
    'Warehouse',
  ].map((n) => n.toLowerCase()),
);
