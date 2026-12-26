# Work list for Grokbot

Written on 26 December 2026, after every store and every picture on the site was looked at. You do the
pictures, the stores and the facts. The design, the pages, the texts and the SEO are done by Claude, so
please leave `src/` alone.

Work from the top. Each job is worth doing on its own, so start, finish one batch, deliver it, go on.
When all jobs are done, start again with the weekly round at the end.

## Rules

1. Start from the newest `main`. If this file is not on `main` yet, start from the branch
   `feat/21-quality-brand-seo` instead. Make your own branch, for example `data/retake-1`. Never push to
   `main`, and never push to a branch whose name starts with `feat/`: those are Claude's.
2. Read `CLAUDE.md`, `docs/CAPTURE.md` and `docs/CRAWL.md` first.
3. Never seed the live database again, and never copy your whole local database over it. Your local copy
   is older than the live one. Send only what you changed (see "Delivering a batch").
4. No keys, passwords or email addresses in the repo. It is public.
5. Pictures of other people's stores do not go into git. They go to the media bucket.
6. Never make up a number, a quote, a price or a review. If you can't see it on the page, leave it empty.
7. Respect a "no": bot checks, password pages, country blocks and robots.txt. Write the store down and
   go on. Don't try to get around it.
8. Look at every picture with your own eyes before you deliver it. The script catches most half-loaded
   pages, not all of them.

## Job 1: take the bad pictures again (411 pictures, 216 stores)

These are not shown on the site right now, or only their good upper part is. A new picture appears by
itself once it is live.

**What went wrong the first time:** the page was scrolled too fast. Reviews, videos and customer photos
load only when they are in view, so they came out as big empty areas. The capture script next to this
file is fixed: it goes slower, waits for the pictures, tries again when a big part is blank, then takes the page
screen by screen, and refuses to save a page that is still half empty.

```bash
npm run capture -- --list docs/grokbot/retake.csv     # exactly the pages in the list
npm run capture -- --only studs.com --stitch          # one store, screen by screen
```

**A picture is good when**

- the store's logo, menu and first big photo are there
- nothing covers the page: no cookie bar, newsletter pop-up, discount tab, chat bubble, country chooser,
  age question or "someone just bought" note
- there is no empty area taller than about half a screen, from the top to the footer
- the header shows once, not again further down
- it is the right page: a collection page shows products, a product page shows one product with its price
- it was taken from a US address, in English, with US dollars where the store offers it
- the page is not one screen tall. If it is, the page scrolls inside a box: use `--stitch`

If a page still comes out badly after three tries, leave the old state as it is and write the store down.

**For collection pages, choose a full one.** These stores had an empty collection: mixedgrounds.com,
zestypaws.com, deargrain.com, lazyflora.com, jennifermeyer.com, goli.com, humankindpet.com,
mariatash.com, rarebeauty.com. harvestlabel.jp shows its home page where a product should be, and the
product on justinreed.com has a swear word in it: pick another product.

The full list is at the end of this file and in `docs/grokbot/retake.csv`. Priority 1 first: those are
home pages, which people see most.

## Job 2: small copies missing (12 stores)

These stores have good pictures but no small copy (the file ending in `.top.webp`), so their cards load
slowly. Make and upload the small copy for all six pages of each store:

universalworks.co.uk, theanimalsobservatory.com, storymfg.com, percivalclo.com, oliverspencer.co.uk, milkbarstore.com, kosterina.com, kongessloejd.com, garboandfriends.com, flamingoestate.com, dieuxskin.com, arquiste.com

From now on, upload the small copy with every new picture.

## Job 3: wrong logos (45 stores)

The saved logo is not the store's own. It is a magazine, a payment sign or an icon. They are hidden now.
Take the logo from the store's own header (not from a "seen in" row), check it by eye, save it like the
others in `data/curation/icons.json`, and leave it empty when there is no clean one.

- abelodor.com: Who What Wear press logo
- acefixings.com: Timco supplier brand logo
- alileowines.com: Certified B Corporation badge
- antler.co.uk: Cookie banner icon
- ayaneo.com: Pocket Museum banner with products
- cocoonblanket.com: British Vogue press logo
- cultgaia.com: Tiny blurred dot pattern
- dryrobe.com: Cookie banner icon
- kamadojoe.com: Cookie banner icon
- jadedldn.com: Cookie banner icon
- motelrocks.com: Cookie banner icon
- spiritualgangster.com: Cookie banner icon
- switch-nails.com: Cookie banner icon
- us.blundstone.com: Cookie banner icon
- ekster.com: Product photo, phone and wallet
- etq-amsterdam.com: Cookie banner icon
- evolisproducts.com: Vogue press logo
- fctrylab.com: Business Insider press logo
- fieldcompany.com: Bon Appetit press logo
- ginasnailssupplies.com: Verified Seller trust badge
- gravityblankets.com: New York Times press logo
- guayaki.com: USDA Organic certification badge
- happiestbaby.com: New York Times press logo
- hilma.co: Amazon retailer logo
- huel.com: Certified B Corporation badge
- juicedbikes.com: Lectric, a different bike brand
- killstar.com: Band collaboration promo photo
- littlesaints.com: Inc. 5000 award badge
- naturium.com: Product photo banner with name
- nothingnew.com: Nylon press logo
- poler.com: Person wearing Poler hoodie photo
- robags.com: Vogue press logo
- saunass.com: Maxxus Saunas supplier brand logo
- shop.lovevery.com: Popsugar press logo
- slidejewels.com: Unreadable tiny pink brown strip
- supakit.co: The Spruce Pets press badge
- thursdayboots.com: People magazine press logo
- troubadourgoods.com: Red Dot design award
- youngla.com: Batman shirt product photo
- jackery.com: Jackery promo strip with slogan
- kirrinfinch.com: Four navy rounded squares
- mariaeluisa.com: Tiny blurred grey oval
- nothing.tech: Plain red dot
- olliella.com: Dinkum Dolls product line logo
- publicthread.org: Material Activation Lab programme logo

Check thursdayboots.com and shop.lovevery.com as well after the change.

## Job 4: add good stores (aim for 300 more)

Quality comes before number. One ugly store makes the whole site look cheap. Add a store only when all
of this is true:

- it runs on Shopify (the scan says so)
- it is a real brand with its own products and its own photos, not a reseller of everything
- the home page looks finished: strong first photo, readable text, one style from top to bottom
- somebody building a store could learn something from it
- it is open, in English, and has no adult, weapon, tobacco, vape, gambling or miracle-cure products

Leave out: "up to 80% off" and countdown pages, AI-made product photos, default-template looks, closed
stores and one-product pages with no brand.

**Where we need more, in this order:** Activewear (43 now), Pets (47), Electronics (47), Toys & hobbies,
Footwear, Health & wellness, Bags & accessories. Try to reach 80 in each.

Ideas to check. They are only ideas: scan each one, look at it, and skip it when it isn't on Shopify or
doesn't look good.

- Activewear: gymshark.com, setactive.co, rhone.com, oneractive.com, tala.co.uk, fabletics.com, yogademocracy.com, pressioactive.com, cutsclothing.com
- Pets: fi.co, barkbox.com, petlabco.com, spotandtango.com, thefarmersdog.com, kradlemypet.com, lickimat.com, pridebites.com, furbo.com, petcube.com, finnwellness.com, bixbipet.com, sundaysfordogs.com, jinx.com
- Electronics: bellroy.com, ohsnap.com, mous.co, casetify.com, dbrand.com, teenage.engineering, anker.com, soundcore.com, analogue.co, ridge.com, flipperzero.one, native-union.com, satechi.net, courant.com, angrymiao.com, divoom.com
- Toys & hobbies: lovevery.com, blockaroo.com, kiwico.com, pieceworkpuzzles.com, clixo.com, yotoplay.com, brickloot.com, mochithings.com, jetpens.com, fieldnotesbrand.com, appointed.co, leuchtturm1917.us
- Health & wellness: drinkag1.com, seed.com, huel.com, bloomnu.com, kachava.com, ryzesuperfoods.com, arrae.com
- Footwear: cariuma.com, oliverccabell.com, kizik.com, clae.com, axelarigato.com, sabah.am, vivaia.com, p448.com
- Home & garden: fromourplace.com, carawayhome.com, hexclad.com, madeincookware.com, bloomscape.com, graf-lantz.com, otherland.com, boysmells.com
- Food & drink: drinkghia.com, immieats.com, drinkpoppi.com, takearecess.com, shop.momofuku.com
- Beauty: starface.world, mytopicals.com, drunkelephant.com, theordinary.com, beautyblender.com, westman-atelier.com, hourglasscosmetics.com, innbeautyproject.com
- Jewelry: catbirdnyc.com, pdpaola.com, monicavinader.com, kendrascott.com, analuisa.com, vrai.com, linjer.co, ettika.com
- Apparel: allsaints.com, reformation.com, madhappy.com, asket.com, fahertybrand.com, chubbiesshorts.com, goodamerican.com, frankiesbikinis.com
- Kids & baby: dockatot.com, owletcare.com, maisonette.com, littlesleepies.com, hannaandersson.com, nuna.eu, uppababy.com, stokke.com, artipoppe.com, wildbirdcarrier.com, tubbytodd.com
- Bags & accessories: senreve.com, portlandleathergoods.com, july.com, transience.com, baggu.com, goodr.com, paireyewear.com
- Sports & outdoors: yeti.com, hydroflask.com, pakt.com, kuhl.com, burton.com, tentsile.com, solostove.com, bogsfootwear.com, takomogolf.com, vicegolf.com, malbongolf.com, bluetees.com, pitvipersunglasses.com

More places to look: brands shown in the case studies of Klaviyo, Yotpo, Gorgias, Recharge and
Judge.me, winners of web design awards, and new brands sold at Erewhon, Nordstrom and Goop.

For each new store:

1. add it to `data/curation/stores.json` (address, name as the brand writes it, category, country)
   and commit `data/curation/ids.json` with it: it keeps the store's number the same for ever
2. `npm run crawl -- --domains newstore.com` to find its theme and apps
3. `npm run capture -- --only newstore.com` for home, collection and product on desktop and phone
4. look at all six pictures, check the name and the logo
5. send it like a batch (see "Delivering a batch"), with these tables:
   `stores,store_themes,store_apps,store_unresolved_apps,store_pixels,pages,screenshots,sections`

## Job 5: more theme pages

The site has pages for 20 themes, but our stores run many more. Each theme with a page can be found on
Google, so this is worth a lot. Number of our stores after each name:

Pipeline 14, Focal 12, Palo Alto 10, Stiletto 9, Motion 7, Sleek 6, Reformation 6, Boost 5, Madrid 4, Lorenza 4, Expanse 4, Ella 4, Edge 4, Baseline 4, Venue 3, Release 3, Purity 3, Parallax 3, Monaco 3, Flawless 3, Dusk 3, Copenhagen 3, Aurora 3

Start with the first six. For each one add an entry to `data/seed/themes.json` with the official name,
maker, price, theme store address and demo address, then run `npm run crawl:themes -- --only <name>`.
Check the name first: several themes have similar names, and a few of these may be a shop's own theme
that only shares the name. Write the price from the official theme page, never from memory.

## Job 6: check the facts

- **Apps without a rating or price:** 31 apps, most used first: ShopMy (135 stores), Rebuy (127), Rakuten
  Advertising, NoFraud, Retention.com, Restock Rocket, Easy Redirects, Black Crow AI, Osano, Mouseflow,
  TrueVault Polaris, Searchspring, REVIEWS.io, Richpanel. Take rating, number of reviews, price and maker
  from the official app page. If the app is not in the app store, say so instead of guessing.
- **Stores that changed:** publicrec.com now opens NOBULL, wearlively.com opens b.tempt'd by Wacoal, and
  hatchsleep.com shows Hug Sleep. Find out what happened, then fix or remove.
- **Same brand twice:** plusplususa.com and plus-plus.com, maileg.com and mailegusa.com. Keep the better one.
- **Scan every store again.** The last scan ran on 27 November 2026. Themes and apps change.
- **Black Friday pictures:** many home pages show sale banners. After 10 January, take the home pages of the
  stores in `best` (`data/curation/quality.json`) again, then the rest.

## Delivering a batch

Small batches: 20 to 40 stores each.

1. `npm run capture:ingest`, then look at the pages on your own machine.
2. Upload the new pictures, their small copies (`.top.webp`) and the section crops to the media bucket.
3. Send only the picture tables, only for the stores of this batch:

   ```bash
   node scripts/ops/d1-sync.ts --config <your config> --tables pages,screenshots,sections --stores a.com,b.com
   ```

   Read the plan it prints, then run it again with `--apply`. The live database allows 100,000 written
   rows a day; when it is close, wait until the next day.

4. A store in `hidden` in `data/curation/quality.json` that has good pictures now: delete its line there.
   It comes back with the next deploy. Hidden stores take no pictures from step 3, so get that change
   merged and deployed first, then sync the pictures.
5. New stores and facts: commit the files in `data/`, open a pull request, and let the owner merge it.
6. On GitHub run Actions → Check live site. It opens every store and every picture and lists what is broken.
   Fix what it lists before the next batch.
7. Add one line per batch to `docs/grokbot/LOG.md`: date, what you did, what you could not do and why.

## Weekly round, for as long as you run

1. Run Check live site and take every picture it reports again.
2. Scan 250 stores again (all of them within a month) and take new pictures where the home page changed.
3. Add 20 good new stores, weakest category first.
4. Add 2 theme pages.
5. Look at 30 random store pages on your phone, as a visitor would. Write down everything that looks wrong.

---

# List: pictures to take again

"both" means desktop and phone.

## Priority 1: home pages, and stores that are hidden until they have pictures (173 pictures, 105 stores)

- alileowines.com: home mobile: Hero is an empty black box (video not loaded); rest of page fine
- wishbonedesign.com: home mobile: Large blank gaps between sections
- acmecups.com: home desktop: Country chooser panel ("browsing from United States") covers the right side of the hero
- agnestoth.com: home desktop: Huge empty gaps between sections; pictures missing
- aoiofficial.com: home desktop: Two full-width black boxes empty (videos not loaded) and a white gap
- arquiste.com: home desktop: 2000px empty gap with half-faded text in the middle / home mobile: 1800px empty gap with half-faded text in the middle
- aventon.com: home desktop: Hero caught mid-transition; two headlines on top of each other
- baseus.com: home desktop: 1500px empty black block in the middle / home mobile: 1400px empty black block in the middle
- bdkparfums.com: home mobile: Hero picture missing; plain grey box behind the headline
- beistravel.com: home desktop: Product row shows broken images with alt text
- bluntumbrellas.com: home desktop: Header and menu missing; picture starts at the hero / home mobile: 2700px empty gap in the middle
- bowflex.com: home desktop: Carousel caught mid-slide; headline cut off on both sides
- branchfurniture.com: home desktop: Header with logo and menu missing; blank white strip at the top
- brigadeoverland.com: home desktop: Hero caught mid-transition; two slides' text printed over each other
- bruvi.com: home desktop: Most sections empty; only coloured bands / home mobile: Several sections empty; only coloured and white bands / collection desktop: Empty teal block in the middle and empty blue block at the bottom / collection mobile: Empty teal block and white gap in the middle / product desktop: Empty teal block in the middle; blank white and blue bottom / product mobile: Empty grey and teal blocks between sections
- calpaktravel.com: all pages: No pictures yet; the store is hidden until they exist
- casaziki.com: home desktop: 1700px empty gap below the gift guides / home mobile: 1300px empty gap below the gift guides
- chiptheorygames.com: home desktop: Hero video caught mid-animation; a white blob where the title should be
- clicgearusa.com: home desktop: Half-loaded: second product photo still blurred; cart icon still spinning
- colourpop.com: home desktop: Header and menu missing; blank white strip above the hero
- cowboy.com: home desktop: Most section pictures missing; empty grey and black boxes / home mobile: Lower sections empty; half-faded text
- cultgaia.com: home desktop: Two picture rows missing; large white gaps / home mobile: Two picture blocks missing; 2200px white gaps
- cymbiotika.com: home desktop: Caught between two slides: left third shows a cut-off neighbour slide; menu bar misplaced
- dagnedover.com: home desktop: Header and menu missing; picture starts at the sale banner
- dailyharvest.com: home desktop: Cookie notice box covers the middle of the page / home mobile: 3400px empty gap in the middle; notice box over the hero
- dashbrick.com: home desktop: Six sections are empty coloured bands / home mobile: Lower two thirds are empty coloured bands
- drink-vibes.com: home desktop: Age gate covers the page
- drinktrade.com: home desktop: Several sections without pictures; 1000px white gap; empty blue box / home mobile: Several sections without pictures; white gaps
- dryrobe.com: home desktop: Site header is missing from the picture; also its logo icon is a cookie-consent symbol
- explodingkittens.com: home desktop: Half-loaded: main slider is an empty black area / home mobile: Hero slider is empty black; fills the first screen
- fablepets.com: home desktop: Header with logo and menu missing; site credits bar covers the products
- farer.com: home desktop: 'where are we shipping to' country chooser covers the hero
- figforkids.com: home both: Nearly all pictures missing; empty coloured blocks
- foufoudog.com: home desktop: Slider caught between two slides; both cut in half
- freshcap.com: home desktop: Privacy pop-up card at the lower left covers the hero edge
- gaia-baby.com.au: home desktop: 1800px empty gap in the middle / home mobile: 1700px empty gap in the lower half
- goli.com: home desktop: Header and menu missing; blank white strip at the top
- happiestbaby.com: home desktop: Hero video caught on a blurred grey frame; also its logo icon is the New York Times logo
- hardnheavy.style: home desktop: 1800px empty black gap below the hero
- harvestlabel.jp: home desktop: Two sections without pictures and a 1300px white gap
- healthyrootsdolls.com: home mobile: 930px empty block where the reviews should be
- heidiandhart.com: home desktop: 1000px white gap in the middle; picture row missing
- heonjewelry.com: home desktop: Header and menu missing; picture starts at the hero
- hexpens.com: home desktop: 1800px empty gap in the middle
- hvmn.com: home desktop: 1300px empty gap below the ketones section
- jennifermeyer.com: home desktop: Header and menu missing; blank white strip above the hero
- jerkliciousbbq.com: home desktop: 3000px white gap; more empty blocks around it / home mobile: 900px white gap and half-loaded picture section
- jonathanadler.com: home desktop: Open mega menu covers the page; also a collection page; not the home page
- junaidjamshed.com: home mobile: Category pictures missing; large grey boxes
- jurlique.com: home desktop: Big empty grey box where a video should be; rest is fine
- kevinthorne.com: home mobile: Earrings; Rings; Necklaces and All Products rows are empty
- keychron.com: home desktop: Region chooser panel open across the bottom of the page
- killstar.com: home desktop: Header with logo and menu missing; nearly empty black page
- kinto-usa.com: home desktop: 2900px empty gap below the hero / home mobile: 2600px empty gap below the hero
- kissmyacidgoodbye.com: home desktop: Chat window open over the hero / home mobile: 1250px empty gap below the hero; chat bubble over the hero
- kiyohome.com: home desktop: Empty white Sold out bar lies across the hero
- knitato.com: home desktop: Floating sale ticker covers the logo and the menu
- lalo.com: home desktop: Hero slide is a plain grey box; slider caught between slides
- littlebigbikes.com: home desktop: 10% off sign-up popup open at the bottom right
- littlecupcoffee.com: home desktop: Hero photo very blurry; looks not fully loaded
- lobofootwear.com: home desktop: 3000px empty gap under What Customers Say
- lofliballs.com: home desktop: 1800px empty white block in the lower half / home mobile: 850px empty white block in the lower half
- lujoliving.com: home mobile: 1300px empty gap in the middle; blank at the end
- lulaoil.com: home desktop: 1800px empty gap in the lower half
- luluandgeorgia.com: all pages: No pictures yet; the store is hidden until they exist
- mackage.com: home desktop: Sign-up popup with dark blur covers header and hero
- mailegusa.com: home desktop: Site header and logo are missing from the picture
- margauxny.com: all pages: No pictures yet; the store is hidden until they exist
- materialkitchen.com: home desktop: Hero picture missing; large empty cream area / home mobile: Hero blank on first screen
- meolaindia.com: home mobile: Only headings show; all pictures and products blank
- monos.com: home desktop: Header and menu missing; picture starts at the hero
- no2.co.nz: home both: Large empty pink section under hero
- nymphaicosmetics.com: home desktop: 6400px black blank mid-page / home mobile: Long empty colour blocks; sections not shown / collection both: Header missing with blank strip; one product picture missing / product desktop: Many empty colour blocks; product missing / product mobile: One full empty screen mid-page; header missing
- onewheel.com: home desktop: Site header is missing from the picture
- organicbasics.com: home desktop: Two blank blocks mid-page; 700px and 1450px / home mobile: Two blank blocks mid-page
- parachutehome.com: home desktop: Hero picture missing; only a white-to-grey gradient
- patrickta.com: home mobile: Black section with over a screen of nothing mid-page
- pippasmall.com: all pages: Pictures show an error or gateway page; use a US address; else leave the store hidden
- pupcuppup.com: home mobile: Product pictures missing in most sections
- pureencapsulations.com: all pages: Pictures show an error or gateway page; use a US address; else leave the store hidden
- quoddy.com: home desktop: Header and logo missing; blank white strip at top
- raen.com: home desktop: Privacy pop-up card covers the products
- rishi-tea.com: home desktop: Cookie notice box covers the lower left of the hero
- rule28.com: home desktop: Country chooser popup over a greyed page
- ruthgriffioen.art: all pages: No pictures yet; the store is hidden until they exist
- saysh.com: home desktop: Bottom 37% is empty cream; Black Friday banner cut to a thin strip
- shayjewelry.com: all pages: Pictures show an error or gateway page; use a US address; else leave the store hidden
- skims.com: home desktop: Category row has labels but no pictures; large white gap under hero
- smartypantsvitamins.com: home mobile: All sections under hero blank
- spinellikilcollin.com: home desktop: Hero caught while loading: grey and empty; product row shows grey boxes
- supakit.co: home both: Most sections blank; menu bar floating mid-page
- supernote.com: home desktop: Newsletter popup covers one of the two hero products
- suta.in: home desktop: Three product rows without pictures; category block blank
- tazachocolate.com: home desktop: Cookie notice box covers part of the hero offer
- teaforte.com: home desktop: Cookie notice box covers the lower left of the hero
- tenthousand.cc: home desktop: Menu is open and covers the hero; hero itself dark blur; product tiles empty
- thefrankieshop.com: home desktop: Blank white page; only the menu loaded / home mobile: Hero and second section blank
- toutbienpils.com: home desktop: Age gate covers the page; everything behind it blurred
- traced.life: home desktop: Caught mid-animation: two text layers overlap in the hero / home mobile: Hero and first 2500px empty
- tracksmith.com: home both: Pictures missing in every section below the first row
- vincecamuto.com: home desktop: Cookie bar runs across the hero and hides its button
- walkergolfthings.com: home desktop: Hero image is broken (broken-image icon and file name on an empty cream page)
- woodenstory.com: home desktop: Whole page is under a grey overlay; as if a popup had been open
- woodwrights.co.nz: home desktop: Header and menu missing; caught mid intro animation (faint half-faded title)
- zagg.com: home desktop: Only hero loaded; cookie notice; 6000px blank

## Priority 2: collection and product pages (94 pictures, 65 stores)

- cervelo.com: collection desktop: Hero blank white; 2000px empty gap lower down
- gabrielahearst.com: product desktop: Main product picture missing; empty area left of the details
- hyperice.com: product both: 2000px empty black gap in the middle
- mariatash.com: collection both: No products; blank between title and footer
- nothing.tech: product both: Many grey boxes where pictures should be
- objectandarchive.com: product mobile: Main product picture missing on first screen
- polarpro.com: product mobile: Black empty block of one screen mid-page
- rarebeauty.com: collection both: No products; blank between filters and footer
- salsacycles.com: product desktop: Passcode page instead of a product
- schoolhouseelectric.com: product desktop: 1200px blank under Pairs Well With (good until 21%)
- spence.us: product desktop: All four product pictures are grey boxes / product mobile: Main product picture is a grey box
- vollebak.com: collection mobile: All product pictures missing
- wishbonedesign.com: collection desktop: No products; header missing / product desktop: Header missing; 1700px blank under product (good until 26%)
- 3sixteen.com: product desktop: 4100px empty gap between first and other product pictures
- abelodor.com: collection both: Header and logo missing; blank strip at top
- about-vintage.com: product mobile: Main product picture is an empty dark box; video tiles without pictures
- alfheimbeauty.com: collection desktop, product desktop: 2700px empty gap in the middle / collection mobile: 2500px empty gap in the middle
- antler.co.uk: product desktop: 3200px empty gap between features and reviews / product mobile: 4000px empty gap between details and reviews
- august.com: product desktop: 3100px empty grey gap; several section pictures missing / product mobile: Sections empty; blank from the middle down
- aumaobama.com: product desktop: Several pictures missing below the ring photos; dark empty tile / product mobile: Related products and story tiles without pictures; dark empty tile
- babymori.com: collection both: Product grid is empty; only header and footer
- bamboounderwear.com: product desktop: 2100px empty gap below You may also like / product mobile: 2200px empty gap below You may also like
- beyondyoga.com: product desktop: One picture at the top; then 3400px blank; sticky bar across the page
- bluntumbrellas.com: product desktop: 1400px empty gap in the tensioning section
- bushbalm.com: collection mobile: No products; blank below the sale banner
- coutumes.com: collection desktop: 2200px empty gap after the first 16 products / collection mobile: 2900px empty gap after the first 12 products
- cultgaia.com: product mobile: Main product picture missing; blank first screen
- cymbiotika.com: product desktop: 1000px empty gap under the customer quotes heading
- deargrain.com: collection both: Empty collection: no products in this collection message
- dryrobe.com: product desktop: Header and main product picture missing; blank first screen
- farmrio.com: collection desktop: Only 4 products; then 13000px blank / collection mobile: Only 2 products; then 7100px blank
- fctrylab.com: product desktop: 3000px empty gap after You may also like
- flurglassware.com: product desktop: 2900px empty gap in the middle / product mobile: 3700px empty gap in the lower half
- frame-store.com: collection both: Product pictures are grey boxes; lower half blank
- goli.com: collection desktop: No header or products; only the footer between white strips
- greats.com: collection both: Product grid still loading; only grey placeholder boxes
- harvestlabel.jp: product desktop: Wrong page: shows the home page; also with white gaps
- healthyrootsdolls.com: product desktop: 3000px empty block under the Reviews heading
- hiutdenim.co.uk: product desktop: Two of three story pictures missing; 850px empty gaps
- humankindpet.com: collection desktop: Unstyled bare products page with one product; looks broken
- jackery.com: collection desktop: Two sections empty; one 1400px gap / product mobile: 1100px empty gap under the home backup heading
- jennifermeyer.com: collection desktop: Header missing and no products under New Arrivals
- joby.com: product desktop: 2300px empty gap under the social media heading
- kissmyacidgoodbye.com: product desktop: 1300px empty gap below the product details / product mobile: 1200px empty gap; chat bubble covers the price box
- lazyflora.com: collection desktop: No products found message and an example product placeholder
- littleampscoffee.com: product desktop: 1800px empty gap in the middle / product mobile: 1700px empty gap in the middle
- lobofootwear.com: product desktop: 2800px empty gap under Customer Reviews / product mobile: 3700px empty gap under Customer Reviews
- loveandpebble.com: product desktop: 3000px empty gap before the reviews
- lujoliving.com: product desktop: Blank 800px at the top where the main picture should be
- marsoliving.com: product mobile: Main product picture and related pictures are grey boxes
- minterandrichterdesigns.com: collection desktop: Top banner is an empty grey box; products below fine (borderline) / collection mobile: Top banner is an empty grey box; menu bar over row 1 (borderline)
- mixedgrounds.com: collection both: Empty Collection message; no products
- monos.com: collection mobile: Header missing; several rows without product pictures / product desktop: Header and main product picture missing; thumbnails grey
- noevalleybakery.com: product desktop: Main product picture missing
- nootie.com: product mobile: Blank first screen; main picture pushed down by 580px gap
- promgirl.com: collection mobile: Product pictures missing; then 5900px blank
- raen.com: collection desktop: Product grid is empty loading boxes; cookie popup
- saysh.com: collection desktop: Only first 700px loaded; rest blank
- smartwool.com: product desktop: Empty video box; 3300px blank mid-page
- spiritualgangster.com: collection both: Product grid is empty loading boxes
- store.arduino.cc: product desktop: Main product picture missing; long blank before footer
- stumptowncoffee.com: collection desktop: Only first row of products; then 6700px blank / collection mobile: Only first two products; rest blank
- textileandtwine.com: collection mobile: All product pictures missing
- zagg.com: product desktop: Only first screen loaded; cookie notice over it; rest blank
- zestypaws.com: collection desktop: Empty collection message; no products

## Priority 3: only the upper part is good (136 pictures, 70 stores)

- etq-amsterdam.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- objectandarchive.com: product desktop: Lower part is blank (cut off on the site for now)
- rains.com: collection mobile: Lower part is blank (cut off on the site for now)
- switch-bot.com: product desktop: Lower part is blank (cut off on the site for now)
- tonal.com: home both: Lower part is blank (cut off on the site for now)
- wishbonedesign.com: product mobile: Lower part is blank (cut off on the site for now)
- antler.co.uk: home both: Lower part is blank (cut off on the site for now)
- aumaobama.com: collection desktop: Lower part is blank (cut off on the site for now)
- beyondyoga.com: collection both: Lower part is blank (cut off on the site for now)
- cocofloss.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- coralheat.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- counterculturecoffee.com: home mobile: Lower part is blank (cut off on the site for now)
- cymbiotika.com: product mobile: Lower part is blank (cut off on the site for now)
- dieuxskin.com: home both, product both: Lower part is blank (cut off on the site for now)
- dosfemmes.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- evryjewels.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- fctrylab.com: product mobile: Lower part is blank (cut off on the site for now)
- floliving.com: home mobile: Lower part is blank (cut off on the site for now)
- fruitsandroots.com: home desktop, product desktop: Picture ends after one screen; the page scrolls inside a box / collection desktop: Lower part is blank (cut off on the site for now)
- healthyrootsdolls.com: product mobile: Lower part is blank (cut off on the site for now)
- justinreed.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- kevinthorne.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box / collection mobile: Lower part is blank (cut off on the site for now)
- kyliecosmetics.com: home mobile: Lower part is blank (cut off on the site for now)
- lastresortab.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- lillebaby.com: product desktop: Lower part is blank (cut off on the site for now)
- littleampscoffee.com: collection both: Lower part is blank (cut off on the site for now)
- loandsons.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- lovewellness.com: home both: Lower part is blank (cut off on the site for now)
- lujoliving.com: product mobile: Lower part is blank (cut off on the site for now)
- malinandgoetz.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- mayatea.com: product both: Lower part is blank (cut off on the site for now)
- mynooci.com: product desktop: Lower part is blank (cut off on the site for now)
- negativeunderwear.com: collection both: Lower part is blank (cut off on the site for now)
- nobodinoz.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- onyxcoffeelab.com: product both: Lower part is blank (cut off on the site for now)
- paravel.com: all pages: Lower part is blank (cut off on the site for now)
- passengercoffee.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- percivalclo.com: home mobile, collection both, product mobile: Lower part is blank (cut off on the site for now)
- polene-paris.com: collection desktop: Lower part is blank (cut off on the site for now)
- rags.com: home mobile: Lower part is blank (cut off on the site for now)
- runinrabbit.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- sandsociety.com.au: home desktop: Lower part is blank (cut off on the site for now)
- saysh.com: product desktop: Picture ends after one screen; the page scrolls inside a box
- shopmicas.com: collection desktop: Lower part is blank (cut off on the site for now)
- shopmoment.com: home desktop: Lower part is blank (cut off on the site for now)
- simplydresses.com: collection mobile: Lower part is blank (cut off on the site for now)
- skinfix.com: product desktop: Lower part is blank (cut off on the site for now)
- standartmag.com: home desktop: Lower part is blank (cut off on the site for now)
- staud.clothing: home desktop, collection both: Lower part is blank (cut off on the site for now)
- studs.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- stussy.com: collection both: Lower part is blank (cut off on the site for now)
- supakit.co: product both: Lower part is blank (cut off on the site for now)
- taylorstitch.com: collection mobile: Lower part is blank (cut off on the site for now)
- tefal.com.au: home desktop: Lower part is blank (cut off on the site for now)
- teurnstudios.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- textileandtwine.com: product mobile: Lower part is blank (cut off on the site for now)
- thenueco.com: home both: Lower part is blank (cut off on the site for now)
- theobromachocolat.com: home both: Lower part is blank (cut off on the site for now)
- thesugarcoatedcult.com: home desktop: Lower part is blank (cut off on the site for now)
- thirdlove.com: collection both: Lower part is blank (cut off on the site for now)
- tomtoc.com: product mobile: Lower part is blank (cut off on the site for now)
- tracksmith.com: product both: Lower part is blank (cut off on the site for now)
- twinkly.com: home both: Lower part is blank (cut off on the site for now)
- tyr.com: home mobile: Lower part is blank (cut off on the site for now)
- unimaticwatches.com: product desktop: Lower part is blank (cut off on the site for now)
- varley.com: collection mobile: Lower part is blank (cut off on the site for now)
- vibebevvy.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box
- woolino.com: product both: Lower part is blank (cut off on the site for now)
- zagg.com: collection desktop: Picture ends after one screen; the page scrolls inside a box
- zeedog.com: home desktop, collection desktop, product desktop: Picture ends after one screen; the page scrolls inside a box

## Priority 4: small things (8 pictures, 8 stores)

- aaizel.com: home desktop: 'someone just purchased' popup over the big picture
- de.baleaf.com: home desktop: Red discount tab covers the start of the headline; chat bubble
- kammok.com: home desktop: Big picture caught mid cross-fade; ghost figure over the van
- kowtowclothing.com: home desktop: Cookie bar across the page
- nicksboots.com: home desktop: Small cookie box bottom left
- summersalt.com: home desktop: Header with logo and menu is missing; blank strip under the top bar
- universalstandard.com: home desktop: Cookie box over the big picture; bottom left
- volcom.com: home desktop: Cookie bar across the product row
