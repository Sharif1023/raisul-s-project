# Raisul’s Marketing Lab

**Responsive marketing portfolio · Tailwind CSS · Seven color themes · Light / Night mode**

Raisul’s Marketing Lab একটি single-page portfolio website। এখানে Meta Ads, Google Ads, web analytics, conversion tracking, marketing strategy, previous work এবং consultation enquiry এক জায়গায় উপস্থাপন করা হয়েছে।

সম্পূর্ণ page markup, Tailwind configuration এবং application JavaScript `index.html`-এর মধ্যে আছে। Logo, portrait এবং campaign images আলাদা `assets/images/` folder থেকে load হয়।

**নথির ভিত্তি:** সর্বশেষ seven-theme + Light/Night source, ৮ ডিসেম্বর ২০২৬।

## Contents

- [Project overview](#project-overview)
- [Technology](#technology)
- [Project files](#project-files)
- [Quick start](#quick-start)
- [Page sections](#page-sections)
- [Themes and appearance](#themes-and-appearance)
- [Responsive layout](#responsive-layout)
- [Interactive components](#interactive-components)
- [Contact form](#contact-form)
- [Customization](#customization)
- [Deployment](#deployment)
- [Accessibility and motion](#accessibility-and-motion)
- [Verification](#verification)
- [Troubleshooting](#troubleshooting)
- [Project contact](#project-contact)

## Project overview

### Main features

- Mobile-এ text ও portrait পাশাপাশি রেখে responsive hero এবং পাশাপাশি দুইটি call-to-action button।
- Marketing skills, বিস্তারিত services, business statistics ও About section।
- তিনটি strategy slide-সহ featured carousel।
- তিন category-এর Previous Work accordion এবং প্রতি category-তে তিনটি project link।
- পাঁচটি “Why Work With Me?” card।
- Validation, email draft এবং copy fallback-সহ consultation form।
- সাতটি coordinated theme; প্রতিটির নিজস্ব Light এবং Night appearance।
- Reference-inspired theme-এ heading font, card corners এবং primary button treatment পরিবর্তন।
- ডান দিক থেকে খোলা responsive navigation drawer।
- Floating WhatsApp, return-to-top control এবং scroll progress indicator।
- Mobile footer-এ centered copyright ও centered theme controls।

### Delivery model

এটি একটি static website। চালানোর জন্য application server, database, npm installation বা build command প্রয়োজন হয় না। Styling-এর জন্য Tailwind CDN এবং font-এর জন্য Google Fonts ব্যবহৃত হয়, তাই সম্পূর্ণ appearance load হতে internet connection প্রয়োজন।

## Technology

| Component | Implementation |
|---|---|
| Markup | HTML5 |
| Styling | Tailwind CSS **3.4.17**, CDN থেকে load করা |
| Theme configuration | HTML-এর মধ্যে Tailwind config এবং CSS color variables |
| Interactions | Inline vanilla JavaScript |
| Body / UI font | DM Sans |
| Default display font | Manrope |
| Teal & Ivory headings | Georgia / Times New Roman / serif stack |
| Icons | Inline SVG এবং existing decorative symbols |
| Theme persistence | Browser `localStorage` |
| Contact workflow | `mailto:` draft + Clipboard API / manual copy fallback |
| Hosting | Static hosting |

বর্তমান Tailwind URL:

```text
https://cdn.tailwindcss.com/3.4.17
```

আলাদা `style.css` বা `main.js` এই delivery-তে প্রয়োজন নেই।

## Project files

README-টি project root-এ, `index.html`-এর পাশে রাখুন।

| Path | Purpose |
|---|---|
| `index.html` | সম্পূর্ণ website: HTML, Tailwind configuration এবং JavaScript |
| `README.md` | এই project documentation |
| `assets/images/logo.png` | Header ও footer logo |
| `assets/images/portrait.png` | Hero portrait |
| `assets/images/meta-ads-ecommerce.jpg` | Meta / e-commerce campaign illustration |
| `assets/images/google-ads-b2b.jpg` | Google Ads / B2B campaign illustration |
| `assets/images/analytics-tracking.jpg` | Analytics ও tracking illustration |
| `index-tailwind-full-code.txt` | আলাদাভাবে দেওয়া full HTML source-এর copy; website চালাতে প্রয়োজন নেই |
| `README.txt` | আগের ZIP-এ থাকা সংক্ষিপ্ত ব্যবহারবিধি; runtime dependency নয় |

HTML-এর image paths relative। তাই hosting-এ upload করার পরও `assets/images/` structure একই রাখুন।

## Quick start

### Option A — Open the HTML

1. পুরো project ZIP extract করুন।
2. `index.html` এবং `assets/` একই project folder-এ রাখুন।
3. Internet connection চালু রেখে browser-এ HTML খুলুন।
4. Header-এর appearance switch এবং footer-এর theme controls দিয়ে পছন্দ বেছে নিন।

আপনার কাছে শুধু full-code TXT থাকলে, তার সম্পূর্ণ content UTF-8 encoding-এ `index.html` নামে save করুন। ছবি দেখানোর জন্য project-এর `assets/` folder-ও লাগবে।

### Option B — Local preview server

Python 3 আগে থেকে থাকলে project root থেকে চালাতে পারেন:

```bash
python -m http.server 8000 --bind 127.0.0.1
```

তারপর browser-এ খুলুন: [http://127.0.0.1:8000](http://127.0.0.1:8000)। Server বন্ধ করতে terminal-এ `Ctrl + C` চাপুন।

এই command কেবল local preview server চালায়; এটি contact form-এর জন্য backend তৈরি করে না।

## Page sections

| Anchor / heading ID | Content |
|---|---|
| `#home` | Hero: “Ensure Your Business's Return on Investment (ROI), Not Just ROAS.” |
| `#expertise` | Experience ও business-focus statistics strip |
| `#services` | “Marketing Skills That Drive Business Growth” — Meta Ads, Google Ads, Web Analytics |
| `#service-offerings-title` | “My Services” heading — Facebook & Instagram Ads, Google Ads Management, Web Analytics & Tracking |
| `#about` | “A Growth Strategist Who Looks Beyond Ads.” |
| `#work` | “Strategy That Connects With Results.” — featured strategy carousel |
| `#previous-work-title` | “Explore My Previous Work” heading — category accordion ও project links |
| `#why-me` | “Why Work With Me?” — পাঁচটি advantage card |
| `#contact` | “Tell me what you’d like to improve” এবং “Start a conversation” form |

`service-offerings-title` ও `previous-work-title` হলো heading ID; সংশ্লিষ্ট nested section-এর আলাদা ID নেই। Navigation-এর **Services** link `#services`-এ এবং **Case Studies** link `#work`-এ যায়।

## Themes and appearance

### Seven palettes

| Theme ID | Visible name | Color direction | Heading / card treatment |
|---|---|---|---|
| `cobalt` | Cobalt & Mint | Cobalt blue, mint, cool paper | Default Manrope display style |
| `forest` | Forest & Gold | Deep green, gold, cream | Default display style, coordinated green palette |
| `plum` | Plum & Rose | Plum, rose, soft paper | Default display style, coordinated purple palette |
| `ocean` | Ocean & Teal | Ocean blue, teal, ice paper | Default display style, coordinated blue palette |
| `coffee` | Sage & Ember | Sage, cream, warm orange | Manrope 800; 26px main cards, 16px compact cards; orange primary actions |
| `classifieds` | Frost & Amber | Ice blue, white, amber | DM Sans 700; 14px main cards, 12px compact cards |
| `skincare` | Teal & Ivory | Deep teal, mint, ivory | Georgia 400 for h1/h2/h3; 20px main cards, 16px compact cards |

Font ও corner treatment-এর পরিবর্তন নতুন তিনটি theme-এ প্রযোজ্য। Original theme-এ ফিরলে তার default typography ও card styling ফিরে আসে। Body text, buttons এবং form controls-এ readable sans-serif style থাকে।

### Light / Night behavior

- Header-এর সূর্য/চাঁদ switch দিয়ে mode পরিবর্তন করা যায়।
- প্রতিটি palette-এর জন্য আলাদা Light ও Night color values আছে।
- Palette বদলালে বর্তমান mode থাকে; mode বদলালে বর্তমান palette থাকে।
- প্রথমবার default palette হলো `cobalt`। Saved mode না থাকলে operating system / browser-এর color preference অনুসরণ করে।
- নিজে mode নির্বাচন করার পরে সেটি system preference-এর ওপর প্রাধান্য পায়।
- Browser storage পাওয়া গেলে দুইটি choice reload-এর পরও থাকে। Storage unavailable হলেও বর্তমান page-এ controls কাজ করে।
- Theme initialization page-এর head-এ হয়, যাতে মূল content render হওয়ার আগেই saved appearance apply হতে পারে।

| Storage key | Stored values |
|---|---|
| `raisuls-marketing-lab-theme` | সাতটি theme ID-এর একটি |
| `raisuls-marketing-lab-mode` | `light` অথবা `dark` |

### Theme controls

Mobile footer-এ Theme label, active theme name এবং সাতটি 44×44px control centered থাকে। Controls দুই row-তে **৪ + ৩** আকারে সাজানো। Keyboard-এর arrow keys, Home এবং End দিয়েও theme নির্বাচন করা যায়।

Night appearance-এ backgrounds, text, cards, fields, feedback, focus rings ও shadows মানিয়ে বদলায়। Logo-র Night presentation CSS দিয়ে করা হয়। Campaign images এবং recognizable service-brand artwork তাদের নিজস্ব রং রাখে।

### Developer API

Page load হওয়ার পরে browser console থেকে:

```javascript
// Select a palette, remember it, and announce the change.
window.marketingLabTheme.apply('coffee', true, true);

// Select and remember Night mode.
window.marketingLabTheme.setMode('dark');

// Read the current choices.
window.marketingLabTheme.current(); // e.g. "coffee"
window.marketingLabTheme.mode();    // "light" or "dark"
```

## Responsive layout

| Width / condition | Behavior |
|---|---|
| ≤950px | Desktop navigation-এর জায়গায় ডান পাশের 50vw drawer |
| ≤850px | My Services grid সর্বোচ্চ দুই column; footer দুই column |
| ≤767px | Hero text ও portrait পাশাপাশি compact layout; Previous Work details নিজস্ব card-এর নিচে; service inclusions More/Less control-এ; contact intro buttons পাশাপাশি; footer copyright/theme centered |
| ≤600px | My Services এক column এবং compact spacing / typography |
| ≥1100px | Appearance switch-এ icon-এর পাশে Light / Night text label |

Marketing skill cards তিনটি পাশাপাশি থাকে। Why Work With Me-এর পাঁচটি card তিন column-এ **৩ + ২** row তৈরি করে। Footer-এর প্রথম row-তে logo ও Contact; দ্বিতীয় row-তে Explore ও Services থাকে যখন দুই-column layout সক্রিয়।

Custom Tailwind variants হলো `to1050`, `to950`, `to850`, `to767`, `to600` এবং `from1100`। Config-এ `under640`-ও সংজ্ঞায়িত আছে, তবে বর্তমান markup-এ ব্যবহার করা হয়নি।

## Interactive components

### Navigation

Mobile/tablet menu ডান দিক থেকে অর্ধেক screen width নিয়ে খোলে। Link নির্বাচন, outside click, Escape, অথবা 950px-এর বড় width-এ resize করলে menu বন্ধ হয়। Escape-এ focus menu toggle-এ ফিরে আসে।

### Service inclusions

767px পর্যন্ত “WHAT’S INCLUDED” list শুরুতে collapsed থাকে। প্রতিটি service-এর **More / Less** আলাদাভাবে কাজ করে। Escape দিয়ে expanded list বন্ধ করা যায়। বড় screen-এ সব inclusion সরাসরি দেখা যায়।

### Previous Work

তিন category-এর keys: `meta`, `google`, `analytics`। শুরুতে Meta card active থাকে, তবে details বন্ধ থাকে।

- Read More চাপলে নির্বাচিত category খোলে; খোলা category-তে আবার চাপলে বন্ধ হয়।
- Desktop-এ horizontal accordion-এর নিচে shared details container ব্যবহার হয়।
- Mobile-এ category cards stack হয়; প্রতিটির তিনটি project link নিজস্ব card-এর নিচে একই row-তে থাকে।
- Hover বা শুধু keyboard focus category নির্বাচন করে না। Enter / Space activate করে।
- Arrow keys, Home ও End category button-এর focus সরায়; Escape details বন্ধ করে।
- Measured height animation দ্রুত repeated input-এর সঙ্গে বর্তমান অবস্থান থেকে খোলা/বন্ধ হতে পারে।
- Responsive পরিবর্তনে project content ও open state বজায় থাকে।

### Featured carousel

তিনটি original slide হলো E-commerce Growth Strategy, Google Ads Strategy এবং Conversion Tracking Setup। Pagination dots ও keyboard দিয়ে slide নির্বাচন করা যায়।

Autoplay interval **৩ সেকেন্ড**। Carousel যথেষ্ট দৃশ্যমান থাকলে, page visible থাকলে, reduced motion বন্ধ থাকলে, carousel region-এ non-touch pointer hover না থাকলে এবং containing section-এ keyboard focus না থাকলে autoplay চলে। Offscreen অবস্থায় autoplay pause হয়।

বর্তমান carousel-এর navigation dots ও keyboard দিয়ে; swipe/drag control বা আলাদা play/pause button এই implementation-এ নেই।

### Scroll controls

Scroll progress indicator page-এর অগ্রগতি দেখায়। Floating return-to-top control 350px-এর বেশি scroll করার পরে পাওয়া যায়। Footer-এর নিচে আলাদা “Back to top” text link নেই; সেখানে theme controls আছে।

## Contact form

### Fields

| Field | Required | Maximum length |
|---|---|---|
| Name | Yes | 80 characters |
| Email address | Yes | 120 characters |
| Website | No | 150 characters |
| Service | Yes | দেওয়া options-এর একটি |
| Business goal | No | 300 characters |

Service options: **Meta Ads**, **Google Ads**, **Conversion tracking**, **Growth strategy**, **Help me choose**।

### Validation and draft workflow

1. Visitor প্রয়োজনীয় তথ্য পূরণ করে **Open Email Draft** চাপেন।
2. Fields validate হয়; সমস্যা থাকলে inline feedback ও summary দেখায় এবং প্রথম invalid field-এ focus যায়।
3. Valid submission-এ **Business Growth Consultation** subject দিয়ে email draft প্রস্তুত হয়।
4. Page configured email application-এ draft খোলার চেষ্টা করে।
5. Visitor সেই email app-এ draft review করে নিজে Send করেন।

**এই form সরাসরি email পাঠায় না।** বর্তমান project-এ backend submission, database বা email-delivery API যুক্ত নেই।

বর্তমান recipient: **info@raisulsmarketinglab.com**।

Website field-এ `example.com` দিলে প্রয়োজনমতো `https://` যোগ হয়। HTTP/HTTPS URL validate করা হয়; credentials বা whitespace-যুক্ত URL গ্রহণ করা হয় না। Business goal-এ live character counter ও automatic height adjustment আছে।

### Copy fallback

Draft প্রস্তুত হওয়ার পরে **Open email app** এবং **Copy enquiry** ব্যবহার করা যায়। Copy enquiry-তে recipient, subject ও message থাকে। Clipboard access unavailable বা rejected হলে readonly text area দেখায় ও text select করে, যাতে manual copy করা যায়।

Clipboard operation চলার সময় copy button সাময়িকভাবে disabled থাকে। কোনো field edit করলে আগের prepared feedback/draft clear হয়; updated তথ্য দিয়ে আবার draft প্রস্তুত করতে হবে। Form-এর তথ্য `localStorage`-এ save করা হয় না।

## Customization

### Common edits

সব প্রধান পরিবর্তন `index.html`-এ করা যায়। নিচের text বা selector খুঁজে সংশ্লিষ্ট অংশ edit করুন।

| কী পরিবর্তন করবেন | কোথায় দেখবেন |
|---|---|
| Browser title / search description | `<title>` এবং `<meta name="description">` |
| Hero heading, CTA, About copy | `#home`, `#about` এবং সংশ্লিষ্ট link text / `href` |
| Logo / portrait | `assets/images/logo.png`, `assets/images/portrait.png` এবং তাদের `<img>` elements |
| Marketing skills | `#services` |
| Service content | `service-offerings-title` ও `.service-offerings-grid` |
| Featured strategies | `data-cap-slide` elements |
| Previous Work | `previous-work-title`, category cards ও `data-pw-samples` groups |
| Advantages | `#why-me` |
| Contact recipient | `consultationForm`-এর `action`, `emailDraftLink` এবং অন্যান্য email links |
| WhatsApp destination | `https://wa.me/8801829850670` search করে সংশ্লিষ্ট links |
| Footer text / navigation | `<footer>` |
| Colors / appearance | `id="colorThemeInit"` script-এর palette definitions |
| Tailwind utilities / breakpoints | `tailwind.config` |

একটি contact value পরিবর্তন করলে তার সব ব্যবহার একসঙ্গে update করুন। Copyright year JavaScript দিয়ে current year অনুযায়ী বসে।

### Images

একই filename ও extension রেখে asset replace করলে markup পরিবর্তন প্রয়োজন হবে না। নতুন filename ব্যবহার করলে matching `src`-ও update করুন। Logo ও portrait-এ transparency এবং campaign image-এ readable text বজায় রাখলে বর্তমান layout-এর সঙ্গে ভালোভাবে মেলে।

### Palette colors, fonts and card corners

`colorThemeInit` script-এর palette object-এ প্রতিটি theme-এর `modes.light` এবং `modes.dark` আছে। প্রতিটি mode-এর:

- `colors` object-এ hex values থাকে।
- `values` object-এ CSS variable-এর RGB channels থাকে; renderer এই values apply করে।

কোনো color edit করলে দুইটি representation মিলিয়ে update করুন। উদাহরণ:

```json
{
  "colors": {
    "brand": "#48674E"
  },
  "values": {
    "--brand-rgb": "72 103 78"
  }
}
```

এটি একটি ছোট উদাহরণ; existing object-এর বাকি tokens রাখুন। `brand` foreground/focus color, `action` / `action-start` / `action-end` filled primary buttons, আর `on-brand` / `on-action` তাদের foreground নিয়ন্ত্রণ করে।

নতুন theme styles-এর প্রধান variables:

```text
--heading-font
--heading-weight
--heading-tracking
--card-radius
--compact-card-radius
```

নতুন palette যোগ করলে initializer-এর definition-এর পাশাপাশি footer-এর matching `data-theme-option` button, accessible label এবং three-color swatch-ও যোগ করুন। শুধু swatch-এর fill পরিবর্তন করলে পুরো page palette পরিবর্তন হবে না।

### Keep component hooks consistent

Service list edit করার সময় `data-service-toggle`, `data-service-panel`, `data-service-label`, panel IDs ও `aria-controls` relationship রাখুন।

Previous Work category-এর একই key এই attributes-এ মিলতে হবে:

```text
data-pw-card
data-pw-open
data-pw-samples
data-pw-mobile-panel
```

বর্তমান keys `meta`, `google`, `analytics`। Main panel ID `pw-project-samples`; mobile panel IDs-এ category key suffix থাকে।

Carousel-এ নতুন original slide যোগ করলে matching zero-based `data-cap-dot`-ও যোগ করুন। JavaScript looping-এর clones নিজে তৈরি করে। Autoplay timing বদলালে interval-এর `3000` এবং visible “CHANGES EVERY 3 SECONDS” text মিলিয়ে update করুন।

Form restyle করার সময় field `name`, `contact-*-error` IDs এবং `aria-describedby` relationship রাখুন। মূল hooks: `consultationForm`, `formSummary`, `formFeedback`, `formStatus`, `emailDraftLink`, `copyEnquiry`, `enquiryPreview`, `enquiryText`।

## Deployment

1. Static host-এর public/document root-এ `index.html` রাখুন।
2. একই root-এ `assets/` folder upload করুন।
3. Relative image paths এবং filename-এর capitalization ঠিক আছে কি না দেখুন।
4. Hosted page খুলে fonts, images, navigation, themes এবং contact draft workflow check করুন।
5. পুরোনো content দেখালে browser hard refresh করুন এবং প্রয়োজনে hosting cache refresh করুন।

এই package-এর জন্য environment variables বা server build command প্রয়োজন নেই। Contact form থেকে automatic email delivery চাইলে সেটির জন্য আলাদা backend বা form service integration করতে হবে।

## Accessibility and motion

- Navigation, appearance switch, theme options, carousel ও disclosure controls keyboard দিয়ে ব্যবহার করা যায়।
- Toggle/disclosure-এ relevant ARIA states, accessible labels এবং closed content-এর `inert` behavior আছে।
- Form labels, inline errors এবং invalid field focus recovery আছে।
- Theme ও mode change-এর জন্য live status announcement আছে।
- Theme controls এবং header controls-এ 44px touch target আছে।
- Reduced-motion preference অনুযায়ী animation ও smooth scrolling সীমিত/বন্ধ হয়; carousel autoplay বন্ধ হয়।
- Hero parallax শুধু hover-capable fine pointer এবং reduced motion বন্ধ থাকলে চলে।
- Scroll-reveal content একবার দেখা হলে দৃশ্যমান থাকে।

## Verification

এই version-এর delivery verification headless Chromium-এর responsive viewports-এ করা হয়েছে। এতে অন্তর্ভুক্ত ছিল:

- সাতটি palette × Light/Night: মোট **১৪টি appearance combination**।
- Theme ও mode persistence, initial system preference, explicit override এবং blocked/invalid storage fallback।
- 320px ও 390px mobile layout এবং tablet / desktop widths।
- Mobile footer centering, ৪+৩ theme controls এবং touch target sizes।
- 951px–1440px-এর নির্বাচিত desktop widths-এ navigation wrapping ও appearance-label behavior।
- Previous Work-এর সব category, mobile project rows, rapid interactions এবং open-state retention।
- Services More/Less, menu Escape, carousel state এবং reduced-motion behavior।
- Contact form-এর default, focus, invalid, draft feedback ও copy fallback states।
- JavaScript syntax, original links / images / form attributes এবং delivery-file consistency।

সংশ্লিষ্ট checks-এ application JavaScript error পাওয়া যায়নি। Email application navigation ও clipboard writes পরীক্ষায় intercept/mock করা হয়েছিল; verification থেকে কোনো message পাঠানো হয়নি।

## Troubleshooting

| সমস্যা | কী check করবেন |
|---|---|
| Page unstyled দেখাচ্ছে | Internet connection এবং Tailwind CDN load হচ্ছে কি না দেখুন। |
| Font আলাদা দেখাচ্ছে | Google Fonts load হচ্ছে কি না দেখুন; unavailable হলে fallback font ব্যবহার হবে। |
| ছবি দেখা যাচ্ছে না | `assets/images/` path, extension ও filename capitalization মিলিয়ে দেখুন। |
| Theme reload-এর পরে থাকছে না | Browser storage block/clear হচ্ছে কি না দেখুন। একই site origin থেকে আবার চেষ্টা করুন। |
| প্রথমবার Night mode খুলছে | Saved mode না থাকলে system preference অনুসরণ করে। Header toggle দিয়ে Light বেছে নিন। |
| Email draft খোলে না | Device-এর configured email app / `mailto:` handler দেখুন; Copy enquiry বা manual copy ব্যবহার করুন। |
| Copy enquiry সরাসরি copy করছে না | Browser clipboard access না দিলে displayed enquiry text manually copy করুন। |
| Mobile service list লুকানো | এটি intended collapsed state; More চাপলে খুলবে। |
| Previous Work hover-এ খুলছে না | Category click/tap অথবা Enter/Space দিয়ে activate করুন। |
| Carousel নিজে বদলাচ্ছে না | Offscreen, hidden tab, hover/focus বা reduced-motion preference autoplay pause করতে পারে; dots দিয়ে নির্বাচন করুন। |
| নতুন code-এর বদলে পুরোনো page আসছে | Browser hard refresh এবং প্রয়োজন হলে hosting cache refresh করুন। |

## Project contact

- **Brand:** Raisul’s Marketing Lab
- **Email:** [info@raisulsmarketinglab.com](mailto:info@raisulsmarketinglab.com)
- **WhatsApp:** [Contact on WhatsApp](https://wa.me/8801829850670)

এগুলো বর্তমান website source-এ ব্যবহৃত contact destination।


Auto deployment test
