/**
 * What each section is for and how to get it right: the short guide under the examples on
 * /sections/<type>. Written from craft knowledge (ecommerce, layout, accessibility), so it never
 * quotes a number. Anything counted comes from our captures and is rendered by TypeFindings.
 *
 * Voice: a store designer talking to the person who owns the shop. Say what to do, then why.
 */
import type { SectionType } from '~/lib/taxonomy';

export interface GuideTip {
  /** What to do, as an instruction. */
  title: string;
  /** Why, and how to tell whether you did it. */
  body: string;
}

export interface SectionGuide {
  /** In a sentence: "a hero section", "hero sections". */
  one: string;
  many: string;
  /** Page heading (never contains the platform's name). */
  heading: string;
  /** Start of the <title>, the way people search for it. */
  search: string;
  /** One sentence under the heading. */
  intro: string;
  /** What the section has to do for the shopper. */
  job: string;
  tips: readonly GuideTip[];
  /** Sections people usually plan together with this one. */
  related: readonly SectionType[];
}

export const GUIDES: Partial<Record<SectionType, SectionGuide>> = {
  hero: {
    one: 'a hero section',
    many: 'hero sections',
    heading: 'Hero section examples',
    search: 'Shopify hero section examples',
    intro: 'The first picture, line and button a shopper sees on the home page.',
    job: 'A hero answers three questions before anyone scrolls: what you sell, who it is for, and where to go next. A beautiful picture that could belong to any shop answers none of them.',
    tips: [
      {
        title: 'Name the product in the headline',
        body: 'Cover the logo and read the hero again. If you could not tell what the shop sells, swap the slogan for plain words: "Linen bedding, washed soft" beats "Made for living".',
      },
      {
        title: 'Give one button the job',
        body: 'Send it to the collection most new visitors want, and label it with where it goes: "Shop bedding", not "Learn more". A second link is fine as long as it looks quieter.',
      },
      {
        title: 'Frame a separate picture for phones',
        body: 'A wide photo cropped to a phone usually loses the product or puts the headline across a face. Upload a tall version, or set the focal point on the image in Shopify and check it at phone width.',
      },
      {
        title: 'Make the words readable on any part of the photo',
        body: 'Text needs a contrast of at least 4.5 to 1 against what is behind it, or 3 to 1 when it is large. Choose a photo with a calm area for the text before you reach for a dark overlay.',
      },
      {
        title: 'Load this picture first',
        body: 'It is normally the largest thing on the screen, so the page feels as fast as this image. Do not lazy load it, export it at the size it is shown, and keep a video poster as light as a photo.',
      },
      {
        title: 'Let the next section peek in',
        body: 'When the hero fills the whole screen with no hint of more, some people think that is the page. Keep it a little shorter than the screen so the row below shows.',
      },
    ],
    related: ['slideshow', 'image-with-text', 'announcement-bar', 'featured-collection'],
  },
  slideshow: {
    one: 'a slideshow',
    many: 'slideshows',
    heading: 'Slideshow examples',
    search: 'Shopify slideshow and banner examples',
    intro: 'Banners that rotate at the top of the home page.',
    job: 'A slideshow lets you show more than one thing in the best spot on the page. The catch is that most people only ever see the first slide, so the rest must be a bonus and never the only way to find something.',
    tips: [
      {
        title: 'Put your best message on slide one',
        body: 'Design the first slide as if it were a hero on its own. If the later slides matter just as much, give each its own section further down instead.',
      },
      {
        title: 'Let people stop it',
        body: 'Anything that moves on its own for more than five seconds needs a way to pause it. Stop the timer when someone hovers, taps or tabs into the slideshow, and do not start it for people who asked their device for less motion.',
      },
      {
        title: 'Keep it to three slides or fewer',
        body: 'Every slide is another large image to load and another decision for the shopper. If nobody on the team can remember what slide four says, cut it.',
      },
      {
        title: 'Make the controls obvious',
        body: 'Use arrows and dots that stand out from the photo and are easy to hit with a thumb. Swiping should work on a phone, and the arrows should have a text label for screen readers.',
      },
      {
        title: 'Keep the text in the same place on every slide',
        body: 'When the headline jumps from left to right, people read nothing. Hold the position, size and button style steady and change only the words and the picture.',
      },
    ],
    related: ['hero', 'announcement-bar', 'collection-list', 'video'],
  },
  'image-with-text': {
    one: 'an image with text section',
    many: 'image with text sections',
    heading: 'Image with text examples',
    search: 'Shopify image with text section examples',
    intro: 'A picture beside a few lines of copy, used for a story, a feature or a promise.',
    job: 'This is the workhorse for explaining one idea: why the material matters, who makes it, how it works. It earns its place when the picture proves the sentence next to it.',
    tips: [
      {
        title: 'One idea for each block',
        body: 'If the paragraph has an "also" in it, it wants to be two sections. A heading, two or three short sentences and one link is plenty.',
      },
      {
        title: 'Show the thing you are describing',
        body: 'Copy about stitching needs a close picture of stitching. A lifestyle photo next to a technical claim makes the claim harder to believe.',
      },
      {
        title: 'Check the order on a phone',
        body: 'When two or three of these alternate left and right, themes stack them on small screens. Make sure every picture ends up above its own text, not above the next one.',
      },
      {
        title: 'Keep lines short enough to read',
        body: 'Around 45 to 75 characters a line is comfortable. On wide screens limit the width of the text column and leave the space empty.',
      },
      {
        title: 'Never put the words in the image',
        body: 'Text that is part of a picture shrinks on phones, cannot be translated and is invisible to search engines and screen readers. Keep it as real text beside the photo.',
      },
    ],
    related: ['rich-text', 'video', 'hero', 'testimonials'],
  },
  video: {
    one: 'a video section',
    many: 'video sections',
    heading: 'Video section examples',
    search: 'Shopify video section examples',
    intro: 'Film on the page, either playing quietly behind text or waiting for a press.',
    job: 'Video is worth its weight when it shows something a photo cannot: how a fabric moves, how a bag opens, how a tool is used. As decoration it mostly slows the page down.',
    tips: [
      {
        title: 'Decide which kind it is',
        body: 'A background loop is silent, short and has no controls. A film people choose to watch needs a clear play button, sound and captions. Mixing the two annoys everyone.',
      },
      {
        title: 'Start with a good still',
        body: 'The poster frame is what shows while the file loads and on phones that block autoplay. Pick it by hand so it works as a photo.',
      },
      {
        title: 'Mute anything that plays by itself',
        body: 'Browsers block autoplay with sound, and shoppers in public thank you. Set it to play inline too, so a phone does not jump to full screen.',
      },
      {
        title: 'Add captions',
        body: 'Many people watch without sound and some cannot hear it. Captions also force the script to make sense on its own.',
      },
      {
        title: 'Keep the file light',
        body: 'A background loop needs ten seconds, no audio track and a modest size. Load it only when it is about to scroll into view if it is not at the top.',
      },
    ],
    related: ['hero', 'image-with-text', 'ugc-gallery', 'product-gallery'],
  },
  'logo-list': {
    one: 'a logo list',
    many: 'logo lists',
    heading: 'Logo list examples',
    search: 'Shopify "as seen in" logo list examples',
    intro: 'A row of press, retailer or partner logos that says other people trust you.',
    job: 'A logo row borrows trust, fast. It works when the visitor recognises at least one name and can tell what the connection is: wrote about you, sells you, or works with you.',
    tips: [
      {
        title: 'Say why the logos are there',
        body: 'A short label such as "Written about in" or "Find us at" turns decoration into proof. Without it people guess, and usually guess that it is filler.',
      },
      {
        title: 'Match the visual weight, not the width',
        body: 'Wide wordmarks and square crests look uneven when they share a height. Adjust each one by eye until none stands out, and set them all in a single colour.',
      },
      {
        title: 'Link to the evidence',
        body: 'If a magazine reviewed you, link the logo to the article. A logo that can be checked is worth several that cannot.',
      },
      {
        title: 'Give every logo a text name',
        body: 'The alt text should be the name of the publication. "Logo 3" tells a screen reader user nothing.',
      },
      {
        title: 'Only show what is true and allowed',
        body: 'Use logos of outlets that really covered you, and check their rules for using the mark. One false badge spoils the honest ones.',
      },
    ],
    related: ['testimonials', 'reviews', 'trust-badges', 'hero'],
  },
  'featured-collection': {
    one: 'a featured collection',
    many: 'featured collections',
    heading: 'Featured collection examples',
    search: 'Shopify featured collection section examples',
    intro: 'A row or grid of products from one collection, placed on the home page.',
    job: 'This is where the home page stops talking and starts selling. It should give a new visitor a quick, honest sample of the range and the prices.',
    tips: [
      {
        title: 'Choose products for a reason and say it',
        body: '"Best sellers" or "Under 50 dollars" helps someone choose. "Featured products" only helps the person who built the page.',
      },
      {
        title: 'Show prices',
        body: 'Hiding the price to earn a click mostly earns a disappointed visitor. Show it, and show "from" when sizes cost different amounts.',
      },
      {
        title: 'Shoot everything the same way',
        body: 'Same angle, same background, same distance. The row should read as one shelf, so the products are what differs and not the photography.',
      },
      {
        title: 'If it scrolls sideways, prove it',
        body: 'Let the next product show at the edge and add arrows people can click. A carousel that ends neatly at the screen edge looks like the whole list.',
      },
      {
        title: 'Always link to the full collection',
        body: 'Put the link beside the heading and again at the end of the row. Whoever liked four products wants the other forty.',
      },
    ],
    related: ['collection-list', 'product-grid', 'upsell', 'hero'],
  },
  'collection-list': {
    one: 'a collection list',
    many: 'collection lists',
    heading: 'Collection list examples',
    search: 'Shopify collection list section examples',
    intro: 'Tiles that send shoppers to the right part of the shop.',
    job: 'A collection list is a map. Someone who does not know your range should be able to look at it and see where the thing they want lives.',
    tips: [
      {
        title: 'Use the words your customers use',
        body: '"Trousers" and "Coats" work. "The Everyday Edit" needs explaining, and nobody stops to ask.',
      },
      {
        title: 'Show a typical product in each picture',
        body: 'Pick an image where the product fills the frame. A mood photo with a model at sunset does not separate shirts from jackets.',
      },
      {
        title: 'Show few enough to compare',
        body: 'Four to eight tiles can be taken in at a glance. More than that and you are rebuilding the menu, which is already at the top of the page.',
      },
      {
        title: 'Make the whole tile a link',
        body: 'People tap the photo, not the caption. Link the tile once instead of linking the image and the text separately, so keyboards and screen readers do not meet everything twice.',
      },
      {
        title: 'Keep names readable on the photo',
        body: 'White text over a pale product disappears. Put the name under the picture, or on a solid strip.',
      },
    ],
    related: ['featured-collection', 'header', 'product-grid', 'hero'],
  },
  'collection-header': {
    one: 'a collection header',
    many: 'collection headers',
    heading: 'Collection header examples',
    search: 'Shopify collection page header examples',
    intro: 'The title, line of text and sometimes a banner above a list of products.',
    job: 'It confirms that the shopper arrived in the right place and then gets out of the way. Every pixel it takes is a pixel of products pushed below the screen.',
    tips: [
      {
        title: 'Keep products on the first screen',
        body: 'A tall banner on a collection page hides what people came for. On a phone, check that at least the first row of products shows without scrolling.',
      },
      {
        title: 'Use the description to help people choose',
        body: 'Two sentences on how these products differ, or which one to start with, is useful. A paragraph of keywords is not, for people or for search engines.',
      },
      {
        title: 'Put long text at the bottom',
        body: 'If you want a buying guide on the page, place it under the products. Shoppers who need it will reach it, and the rest will not have to pass it.',
      },
      {
        title: 'Offer the obvious next split',
        body: 'Links to narrower collections, such as "Wool" and "Waterproof" under Coats, are quicker than opening the filters.',
      },
      {
        title: 'Make the collection name the page heading',
        body: 'There should be one main heading and it should be the collection. A campaign slogan in its place confuses screen readers and search results.',
      },
    ],
    related: ['filters', 'product-grid', 'breadcrumbs', 'collection-list'],
  },
  filters: {
    one: 'a filter bar',
    many: 'filter bars',
    heading: 'Collection filter and sorting examples',
    search: 'Shopify collection filter examples',
    intro: 'The controls that narrow and sort a list of products.',
    job: 'Filters turn a long list into a short one. They work when the choices match how people decide: size first for clothing, room or colour for furniture, skin type for skincare.',
    tips: [
      {
        title: 'Lead with the filter people ask for',
        body: 'In clothing that is size, and only sizes in stock. Order the rest by how often it settles a purchase, and drop filters that match nearly everything.',
      },
      {
        title: 'Show what is on, and make it easy to undo',
        body: 'Active filters belong above the products as small removable labels with a "Clear all". Nobody should have to open the panel to find out why the list is short.',
      },
      {
        title: 'Say how many products are left',
        body: 'A count that updates tells people whether to keep narrowing. Hide or grey out options that would lead to nothing.',
      },
      {
        title: 'On a phone, use a full panel with one clear button',
        body: 'Open filters as a sheet, let people pick several, and close it with "Show 24 products". Reloading the list after each tap makes them lose their place.',
      },
      {
        title: 'Keep the choices in the address',
        body: "A filtered page should survive the back button and be easy to send to a friend. Shopify's own filters do this, and some apps do not.",
      },
    ],
    related: ['product-grid', 'collection-header', 'header', 'breadcrumbs'],
  },
  'product-grid': {
    one: 'a product grid',
    many: 'product grids',
    heading: 'Product grid examples',
    search: 'Shopify collection page and product grid examples',
    intro: 'The main list of product cards on a collection page.',
    job: 'The grid lets people compare quickly and rule things out. A good card answers enough to decide whether to click: what it looks like, what it costs, and whether it comes in the right version.',
    tips: [
      {
        title: 'Keep pictures identical in shape',
        body: 'One ratio for every card, with the product at the same size in the frame. Uneven pictures make a tidy range look like a market stall.',
      },
      {
        title: 'Put the facts that decide on the card',
        body: 'Price always. Then the one or two things people compare in your category: colours, size range, weight, rating. Everything else can wait for the product page.',
      },
      {
        title: 'Two columns on a phone, unless detail matters',
        body: 'Two columns suit most clothing and homeware. For products chosen on fine detail, one large picture for each row is easier to judge.',
      },
      {
        title: 'Say when something is sold out',
        body: 'Mark it on the card and move it down the list. Finding out on the product page feels like a trick.',
      },
      {
        title: 'Load more without losing people',
        body: 'A "Show more" button keeps the footer reachable, which endless scrolling does not. Whatever you use, going back from a product must return to the same spot.',
      },
    ],
    related: ['filters', 'collection-header', 'featured-collection', 'upsell'],
  },
  upsell: {
    one: 'an upsell section',
    many: 'upsell and cross-sell sections',
    heading: 'Upsell and cross-sell examples',
    search: 'Shopify upsell and cross-sell section examples',
    intro: 'Bundles, matching items and "you may also like" on product pages.',
    job: 'A good suggestion does the shopper a favour: the case that fits this phone, the tray that fits this stove. A random row of products asks them to start browsing again, away from the thing they were about to buy.',
    tips: [
      {
        title: 'Suggest what goes with it, not more of the same',
        body: 'Next to the buy button, show items that complete the product. Alternatives belong lower down, for people who have decided this one is not right.',
      },
      {
        title: 'Say why the items belong together',
        body: '"Fits this pan" or "Worn in the photo" is a reason. "You may also like" is a guess, and it reads like one.',
      },
      {
        title: 'Let people add without leaving',
        body: 'A checkbox or a small add button keeps them on the page. If the extra needs a size, ask for it right there.',
      },
      {
        title: 'Do the sums out loud',
        body: 'For a bundle, show the total, the saving in money and the price of each part. If there is no saving, sell the convenience and do not pretend.',
      },
      {
        title: 'Never add something for them',
        body: 'Boxes that are ticked in advance feel like a trap, and in the European Union and the UK that kind of default is not allowed for paid extras.',
      },
    ],
    related: ['buy-box', 'recently-viewed', 'featured-collection', 'reviews'],
  },
  'recently-viewed': {
    one: 'a recently viewed row',
    many: 'recently viewed rows',
    heading: 'Recently viewed product examples',
    search: 'Shopify recently viewed products examples',
    intro: 'A quiet row that takes shoppers back to products they already opened.',
    job: 'People compare by opening one product, then another, then trying to find the first again. This row is their history, so it has to be easy to spot and accurate.',
    tips: [
      {
        title: 'Leave out the product they are on',
        body: 'It sounds obvious, and many stores get it wrong. The first tile should be the last product they looked at.',
      },
      {
        title: 'Hide the row until it has something to say',
        body: 'On a first visit there is no history. An empty heading, or a row filled with best sellers under the wrong name, looks broken.',
      },
      {
        title: 'Keep it low on the page',
        body: 'It is a safety net. Put it after the reviews and the suggestions, where people go when they are not convinced yet.',
      },
      {
        title: 'Show the version they chose',
        body: 'If they looked at the green one, show the green one and link back to it. A different colour makes people doubt it is the same product.',
      },
    ],
    related: ['upsell', 'product-grid', 'buy-box', 'featured-collection'],
  },
  'product-gallery': {
    one: 'a product gallery',
    many: 'product galleries',
    heading: 'Product gallery examples',
    search: 'Shopify product image gallery examples',
    intro: 'The pictures and video on a product page.',
    job: 'The gallery does the job of picking something up in a shop. Each picture should settle a doubt: how big it is, what it feels like, how it looks on a person, what is in the box.',
    tips: [
      {
        title: 'Give every picture a question to answer',
        body: 'Start with a plain shot of the whole product. Then scale, texture, the product in use, the back, and what arrives. Five that answer something beat twelve angles of the same view.',
      },
      {
        title: 'Show size with something familiar',
        body: 'A hand, a person with their height given, a table. Measurements in the text help, but people judge size with their eyes.',
      },
      {
        title: 'Switch the pictures when the colour changes',
        body: 'Choosing blue and still seeing red makes people wonder which one will arrive. Attach images to the variants so the gallery follows the choice.',
      },
      {
        title: 'Keep the next picture visible on a phone',
        body: 'Thumbnails or a sliver of the next image say there is more. Dots alone are easy to miss, and a counter such as "2 of 7" is better.',
      },
      {
        title: 'Let people zoom properly',
        body: 'Upload large files and allow pinch to zoom on phones. A zoom that only enlarges a small picture shows blur instead of fabric.',
      },
      {
        title: 'Describe the image in the alt text',
        body: '"Green wool coat, back view, belt tied" helps people who cannot see it and people who search by image. Repeating the product name on every photo helps nobody.',
      },
    ],
    related: ['buy-box', 'product-details', 'video', 'reviews'],
  },
  'buy-box': {
    one: 'a buy box',
    many: 'buy boxes',
    heading: 'Product page buy box examples',
    search: 'Shopify product page buy box examples',
    intro: 'The title, price, options and add to cart button on a product page.',
    job: 'This is where the decision is made. The buy box has to say what it is, what it costs all in, which version you are choosing and what happens next, in that order and without a search.',
    tips: [
      {
        title: 'Keep the price next to the name',
        body: 'Price is the second thing people look for. If it changes with the size, change it as they choose. If there is an earlier price beside it, that price has to be a real one.',
      },
      {
        title: 'Show options as buttons, not a menu',
        body: 'Sizes and colours laid out as buttons show the whole range at once. Write the name of the chosen colour next to the swatches, because "Sage" and "Moss" look alike on a screen.',
      },
      {
        title: 'Keep sold out sizes visible',
        body: 'Mark them clearly and offer an email when they return. If they vanish, people assume you never made their size.',
      },
      {
        title: 'Answer delivery and returns beside the button',
        body: 'When it will arrive, what shipping costs and how returns work. Those are the last doubts before paying, and a link to a policy page is one step too many.',
      },
      {
        title: 'One main button, in one strong colour',
        body: 'Add to cart should be the heaviest thing in the box. Express buttons, wishlists and pay later messages can sit under it, a size quieter.',
      },
      {
        title: 'Keep the button in reach on a phone',
        body: 'Once it scrolls away, a slim bar with the price, the chosen option and the button saves a long trip back up. Make sure it does not cover the page text or a chat bubble.',
      },
    ],
    related: ['product-gallery', 'product-details', 'trust-badges', 'upsell'],
  },
  'product-details': {
    one: 'a product details section',
    many: 'product details sections',
    heading: 'Product description and details examples',
    search: 'Shopify product description layout examples',
    intro: 'Descriptions, specifications, tabs and accordions on a product page.',
    job: 'By the time people read this they are interested and looking for a reason to say no. Give them facts they can check: materials, sizes, care, what is included, what it does not do.',
    tips: [
      {
        title: 'Open with the answer, not the story',
        body: 'The first two lines should say what it is and why someone would pick it. The story of the workshop is worth telling, further down.',
      },
      {
        title: 'Put facts in a list or a table',
        body: 'Dimensions, weight, materials and compatibility are looked up, not read. A paragraph hides them.',
      },
      {
        title: 'Use an accordion for what only some people need',
        body: 'Care, shipping and full specifications can fold away. Whatever most buyers ask should be open from the start, because folded content gets missed.',
      },
      {
        title: 'Name the panels plainly',
        body: '"Size and fit", "Materials", "Delivery". Clever names make people open every panel to find one fact.',
      },
      {
        title: 'Keep the facts in metafields',
        body: 'Put materials or dimensions in Shopify metafields and let the template place them. Every product then answers the same questions in the same order, and you edit a value once.',
      },
    ],
    related: ['buy-box', 'faq', 'image-with-text', 'reviews'],
  },
  reviews: {
    one: 'a reviews section',
    many: 'reviews sections',
    heading: 'Customer review section examples',
    search: 'Shopify review section examples',
    intro: 'Star ratings, written reviews and customer photos.',
    job: 'Reviews let a shopper ask people who already bought it. They read them to find someone like themselves and to see what goes wrong, so a wall of five stars with no detail does less than you think.',
    tips: [
      {
        title: 'Show the spread, not just the average',
        body: 'A bar for each star rating lets people jump straight to the critical ones. That is the part they trust, and it makes the good reviews easier to believe.',
      },
      {
        title: 'Collect the details that help someone decide',
        body: 'Ask for size bought, height, skin type or how long they have had it, and show the answers beside the name. "True to size" from someone your height settles more than ten compliments.',
      },
      {
        title: 'Put customer photos first',
        body: 'Real homes and real people answer questions your studio shots cannot. Make them easy to open and to swipe through.',
      },
      {
        title: 'Repeat the rating near the price',
        body: 'A small line with the score and the number of reviews, linked to this section, tells people it exists. Most will not scroll to find out.',
      },
      {
        title: 'Answer the bad ones',
        body: 'A calm public reply with a fix does more for trust than hiding the complaint. Removing negative reviews is also against consumer law in many countries.',
      },
      {
        title: 'Reserve the space while it loads',
        body: 'Review widgets often arrive late and push the page down as someone is about to tap. Give the block a minimum height so nothing jumps.',
      },
    ],
    related: ['testimonials', 'ugc-gallery', 'buy-box', 'trust-badges'],
  },
  testimonials: {
    one: 'a testimonials section',
    many: 'testimonial sections',
    heading: 'Testimonial section examples',
    search: 'Shopify testimonial section examples',
    intro: 'Hand-picked quotes from customers or the press.',
    job: 'A testimonial is a review you chose, so it carries less weight unless it is specific. One sentence about a real problem you solved beats a slider of "Love it!".',
    tips: [
      {
        title: 'Pick quotes that answer a doubt',
        body: 'Match each quote to something that stops people buying: the price, the fit, whether it lasts. If a quote could be about any shop, leave it out.',
      },
      {
        title: 'Say who is speaking',
        body: 'A full name, a place, and what they bought. With permission, a photo. An unnamed quote reads as if you wrote it.',
      },
      {
        title: 'Cut, but never change',
        body: 'Trim a long quote to its best sentence and keep their words, odd grammar included. Polished quotes sound invented.',
      },
      {
        title: 'Show two or three at once',
        body: 'On a wide screen there is room to lay them side by side. A slider that changes while you are reading is worse than no quotes at all.',
      },
      {
        title: 'Link to the full reviews',
        body: 'It shows you are not hiding the rest, and it sends convinced readers towards the product.',
      },
    ],
    related: ['reviews', 'logo-list', 'ugc-gallery', 'image-with-text'],
  },
  'ugc-gallery': {
    one: 'a social feed',
    many: 'social and customer photo feeds',
    heading: 'Social feed and customer photo examples',
    search: 'Shopify Instagram feed and UGC section examples',
    intro: 'Instagram feeds, shoppable videos and photos from customers.',
    job: 'It shows the product out in the world, in light you did not control. It stops helping the moment it becomes a row of random posts that lead people away to another app.',
    tips: [
      {
        title: 'Tag the products in each post',
        body: 'A photo someone likes should lead to the thing in it, on your store. Sending them to a social app is a door out of the shop.',
      },
      {
        title: 'Choose by hand',
        body: 'An automatic feed will one day show a giveaway post or an apology on your home page. Pick the posts, and refresh them when the season changes.',
      },
      {
        title: 'Ask before you use a customer photo',
        body: 'A hashtag is not permission. Get a clear yes, credit the person and keep the message.',
      },
      {
        title: 'Load it late',
        body: 'Feeds bring a lot of script and many images. Place the section low on the page and let it load when it scrolls into view.',
      },
      {
        title: 'Keep video quiet until someone presses play',
        body: 'Silent previews are fine. A dozen clips running together drain a phone battery and make the page stutter.',
      },
    ],
    related: ['reviews', 'testimonials', 'video', 'image-with-text'],
  },
  'trust-badges': {
    one: 'a trust badge row',
    many: 'trust badge rows',
    heading: 'Trust badge and guarantee examples',
    search: 'Shopify trust badge examples',
    intro: 'Short promises about delivery, returns, guarantees and payment.',
    job: 'These lines remove small worries at the moment they come up. They only work when each one is a promise you could be held to.',
    tips: [
      {
        title: 'Write the promise with its terms',
        body: '"Free returns for 60 days" is a promise. "Hassle free returns" is a wish. Numbers and conditions make people believe you.',
      },
      {
        title: 'Put them near the decision',
        body: 'Under the add to cart button is worth more than a band across the footer. Three or four is enough, and the first should be the one customers ask you about most.',
      },
      {
        title: 'Skip the padlocks',
        body: 'Generic "secure checkout" seals copied from the web make a real shop look like a doubtful one. The wallet and card logos people already know do that job.',
      },
      {
        title: 'Never use an icon alone',
        body: 'A truck could mean free, fast or tracked. Keep the words, in text that is still easy to read on a phone.',
      },
      {
        title: 'Link to the full terms',
        body: 'Anyone who cares enough to check should be one tap from the policy, and the policy should say the same thing.',
      },
    ],
    related: ['buy-box', 'reviews', 'logo-list', 'faq'],
  },
  newsletter: {
    one: 'a newsletter signup',
    many: 'newsletter signups',
    heading: 'Newsletter signup examples',
    search: 'Shopify newsletter signup section examples',
    intro: 'Email and text message forms that sit in the page.',
    job: "You are asking for a place in someone's inbox, so say what they get and how often. A form in the page is patient: it can wait for the people who are already interested.",
    tips: [
      {
        title: 'Offer something real',
        body: 'A first order discount, early access or a useful guide. "Join our newsletter" gives no reason to.',
      },
      {
        title: 'Ask for one thing',
        body: 'Email only. Every extra field costs signups, and you can ask for a birthday or a preference later, once they have heard from you.',
      },
      {
        title: 'Give the field a label that stays',
        body: 'Text inside the box disappears when people start typing. Keep a visible label, and mark the field as an email so phones show the right keyboard and fill it in.',
      },
      {
        title: 'Say what happens next',
        body: 'Replace the form with a clear message: "Check your inbox for the code". An error should say what is wrong, next to the field.',
      },
      {
        title: 'Be straight about consent',
        body: 'Text messages need their own clear consent, separate from email. Do not tick the box for people, and link to the privacy policy.',
      },
      {
        title: 'Do not ask twice',
        body: 'If a pop-up already asked, let the one in the page be quiet. Two forms with two different discounts teach people to wait for the better one.',
      },
    ],
    related: ['footer', 'announcement-bar', 'loyalty', 'blog-posts'],
  },
  loyalty: {
    one: 'a loyalty section',
    many: 'loyalty and rewards sections',
    heading: 'Loyalty and rewards examples',
    search: 'Shopify loyalty program page examples',
    intro: 'Points, tiers and referral offers explained on the page.',
    job: 'People join a program when they can work out what they will get without a calculator. Explain it in money and in one line before you explain the rules.',
    tips: [
      {
        title: 'Translate points into money',
        body: '"Spend 100, get 5 back" is clear. "Earn 3 points per dollar, redeem from 500" is homework.',
      },
      {
        title: 'Show how close the first reward is',
        body: 'If it takes four orders to earn anything, most people will never feel it. Give something for the first purchase or for joining.',
      },
      {
        title: 'Explain it in three steps',
        body: 'Join, earn, spend. One short line for each, and a link to the full rules for those who want them.',
      },
      {
        title: 'Remind people where they shop',
        body: '"Earn 4.50 back on this" beside the price does more than a page nobody visits. Show signed in customers their balance in the cart.',
      },
      {
        title: 'Say when points expire',
        body: 'Put it in the main text. Finding out by losing them is how a loyalty program loses customers.',
      },
    ],
    related: ['newsletter', 'announcement-bar', 'buy-box', 'trust-badges'],
  },
  'rich-text': {
    one: 'a rich text section',
    many: 'rich text sections',
    heading: 'Rich text section examples',
    search: 'Shopify rich text section examples',
    intro: 'A headline and a few lines of copy, with no picture to lean on.',
    job: 'With nothing but words, the words have to be worth stopping for. It works as a pause between busy sections: a clear statement of what you do, or a change of subject.',
    tips: [
      {
        title: 'Say something only you could say',
        body: "Swap your name for a competitor's. If the sentence is still true, rewrite it with a fact: where it is made, since when, how many hours it takes.",
      },
      {
        title: 'Make the size match the length',
        body: 'One sentence can be large. Three sentences at that size become a wall. Set longer text at reading size with a comfortable line length.',
      },
      {
        title: 'Centre short lines only',
        body: 'Centred text is fine up to two or three lines. Anything longer is easier to read from a straight left edge.',
      },
      {
        title: 'Give it room',
        body: 'The space above and below is the design. If it feels empty, the sentence is weak, not the section.',
      },
      {
        title: 'Use a real heading',
        body: 'Mark the headline as a heading, in the right order for the page, so people who listen to pages can jump to it.',
      },
    ],
    related: ['image-with-text', 'testimonials', 'hero', 'logo-list'],
  },
  faq: {
    one: 'an FAQ section',
    many: 'FAQ sections',
    heading: 'FAQ section examples',
    search: 'Shopify FAQ section examples',
    intro: 'Questions and answers on product, help and home pages.',
    job: 'A good FAQ is your support inbox, answered in public. It should stop the emails you get every week and settle the last doubt before someone buys.',
    tips: [
      {
        title: 'Take the questions from real messages',
        body: 'Look at the last fifty support emails and use the customer\'s wording. Questions nobody asks, such as "Why are you the best?", make people stop reading.',
      },
      {
        title: 'Answer in the first sentence',
        body: '"Yes, within 30 days." Then the detail. People open a question to get an answer, not an introduction.',
      },
      {
        title: 'Put product questions on the product page',
        body: 'Will it fit my car, is it safe for cats, can I wash it. Those belong beside that product. Shipping and returns can live on one help page.',
      },
      {
        title: 'Order by how often it is asked',
        body: 'The top three do most of the work. With more than ten, split them under short headings or add a search box.',
      },
      {
        title: 'Build it so it opens with a keyboard',
        body: "Each question should be a real button that says whether it is open. Themes that use the browser's own details element get this for free.",
      },
      {
        title: 'Do not hide the important answers',
        body: 'If most buyers need to know it, say it openly near the price and repeat it here.',
      },
    ],
    related: ['product-details', 'trust-badges', 'reviews', 'buy-box'],
  },
  'blog-posts': {
    one: 'a blog posts section',
    many: 'blog post sections',
    heading: 'Blog post section examples',
    search: 'Shopify blog posts section examples',
    intro: 'Article cards that bring your journal into the shop.',
    job: 'Articles help people who are not ready to buy yet: how to choose, how to care for it, what it is like to use. On a home page the section should offer help, not prove that you have a blog.',
    tips: [
      {
        title: 'Pick articles that help someone choose',
        body: '"How to pick a knife for your kitchen" sells knives. "Our weekend at the trade show" does not. Show the useful one first even if it is older.',
      },
      {
        title: 'Write titles that say what is inside',
        body: 'Cards show little more than a title, so it has to work alone. Skip the pun or put it in the article.',
      },
      {
        title: 'Hide the date if you post rarely',
        body: 'A last post from two years ago makes a shop look closed. Leave dates to news and keep guides up to date.',
      },
      {
        title: 'Lead back to the products',
        body: 'Link the products you mention inside the article, and place them near the end as well. A reader who agrees with you should not have to search for the thing.',
      },
    ],
    related: ['newsletter', 'image-with-text', 'rich-text', 'faq'],
  },
  header: {
    one: 'a header',
    many: 'headers',
    heading: 'Header and navigation examples',
    search: 'Shopify header and navigation menu examples',
    intro: 'Logo, menu, search and cart, at the top of every page.',
    job: 'The header is the one part of the shop everybody uses. It should let a stranger see what you sell, find a product by name and get to their cart, without thinking about the header at all.',
    tips: [
      {
        title: 'Name what you sell in the menu',
        body: '"Knives, Pans, Boards" tells people more than "Shop, Collections, About". With a small range, list the categories directly and skip the drop-down.',
      },
      {
        title: 'Show the search field',
        body: 'People who search know what they want. On a wide screen show the box, not only an icon, and let it suggest products as they type.',
      },
      {
        title: 'Keep large menus shallow',
        body: 'One panel with clear groups beats menus that open other menus. It has to open with a click and a keyboard as well as on hover, and close with Escape.',
      },
      {
        title: 'Put the essentials where thumbs go',
        body: 'On a phone keep menu, logo, search and cart in the bar, each at least 44 pixels to tap. Accounts and language can move into the menu.',
      },
      {
        title: 'If it sticks, make it slim',
        body: 'A fixed header takes space from every screen of every page. Shrink it as people scroll down, or bring it back only when they scroll up.',
      },
      {
        title: 'Show that the cart has something in it',
        body: 'A number people can read, not only a dot. It is the quickest way back to paying.',
      },
    ],
    related: ['announcement-bar', 'footer', 'breadcrumbs', 'hero'],
  },
  'announcement-bar': {
    one: 'an announcement bar',
    many: 'announcement bars',
    heading: 'Announcement bar examples',
    search: 'Shopify announcement bar examples',
    intro: 'The thin strip above the header for shipping offers, sales and notices.',
    job: 'It is the first line of text on every page, so it should hold the one fact that changes whether people buy today. Usually that is delivery.',
    tips: [
      {
        title: 'Say one thing',
        body: '"Free delivery over 50" is read in a second. Three messages that rotate are three messages nobody finishes.',
      },
      {
        title: 'Put the number in',
        body: 'The threshold, the percentage, the last order date. "Free shipping available" makes people go and look for the catch.',
      },
      {
        title: 'Keep it to one line on a phone',
        body: 'Test the text at 360 pixels wide. If it wraps, it pushes the whole shop down on every page. Write a shorter version for small screens.',
      },
      {
        title: 'Link it, or do not look like a link',
        body: 'If the bar mentions a sale, tapping it should open the sale. If it only informs, avoid underlines and arrows.',
      },
      {
        title: 'Give it a colour that stands apart and stays readable',
        body: 'It should differ from the header and still reach a contrast of 4.5 to 1. Small pale text on a brand colour is the usual mistake.',
      },
      {
        title: 'Take it down when it is over',
        body: 'An ended sale in the first line of the site says nobody is minding the shop. Schedule the change when you schedule the sale.',
      },
    ],
    related: ['header', 'hero', 'newsletter', 'footer'],
  },
  footer: {
    one: 'a footer',
    many: 'footers',
    heading: 'Footer examples',
    search: 'Shopify footer examples',
    intro: 'Help links, policies, signup and payment icons at the bottom of every page.',
    job: 'People scroll to the footer on purpose: to find returns, a phone number, or proof that this is a real company. Treat it as the help desk, not the attic.',
    tips: [
      {
        title: 'Lead with help',
        body: 'Shipping, returns, contact and size guide come first. Those are what people look for down there, often after they have already bought.',
      },
      {
        title: 'Show that you exist',
        body: 'A company name, an address and a way to reach a person. In many countries it is required, and everywhere it is what a careful shopper checks before paying a shop they do not know.',
      },
      {
        title: 'Group links under plain headings',
        body: 'Three or four short columns with names such as "Help" and "Company". On a phone they can fold, as long as contact and returns are quick to reach.',
      },
      {
        title: 'Do not repeat the whole menu',
        body: 'The main collections are fine. Forty product links make the help links impossible to find.',
      },
      {
        title: 'Keep the small print readable',
        body: 'Grey on grey at 11 pixels fails people and accessibility rules alike. Use at least 14 pixels for links and enough space to tap them.',
      },
    ],
    related: ['newsletter', 'header', 'trust-badges', 'faq'],
  },
  breadcrumbs: {
    one: 'a breadcrumb trail',
    many: 'breadcrumb trails',
    heading: 'Breadcrumb examples',
    search: 'Shopify breadcrumb examples',
    intro: 'The small path that shows where a page sits in the shop.',
    job: 'Many visitors land straight on a product from an ad or a search result. Breadcrumbs tell them which shelf they are standing at and give them a way to see the rest of it.',
    tips: [
      {
        title: 'Show the shelf, not the history',
        body: 'The trail should be Home, Coats, Wool coat, whatever route someone took. The back button already handles history.',
      },
      {
        title: 'Make every step a link except the last',
        body: 'The last step is the page they are on. Marking it as the current page tells screen readers the same thing.',
      },
      {
        title: 'Choose one main collection for each product',
        body: 'A product in six collections needs one home for its trail. Pick the one a stranger would expect, not the current campaign.',
      },
      {
        title: 'Keep it quiet and tappable',
        body: 'Small text is right, but leave enough space around each link for a thumb. On a phone a single link back to the collection is often enough.',
      },
      {
        title: 'Add the structured data',
        body: 'Breadcrumb markup lets search engines show the path under your result. Many themes include it, so check before adding it twice.',
      },
    ],
    related: ['header', 'collection-header', 'filters', 'product-grid'],
  },
};
