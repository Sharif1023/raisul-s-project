"""Build a React render tree and editing schema from the supplied HTML design."""
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote
from lxml import html

source, project = map(Path, sys.argv[1:3])
document = html.document_fromstring(source.read_bytes())
scripts = document.xpath('//script')
theme = scripts[0].text
split = theme.index('})({')
palette = json.loads(theme[split + 3:].strip().removesuffix(');'))
for details in palette.values():
    style = details['style']
    heading_font = style.get('--heading-font')
    registered_fonts = {
        'Manrope, sans-serif': '"Manrope Variable", sans-serif',
        'DM Sans, sans-serif': '"DM Sans Variable", sans-serif',
    }
    if heading_font in registered_fonts:
        style['--heading-font'] = registered_fonts[heading_font]
config = json.loads(scripts[2].text.split('tailwind.config = ', 1)[-1].strip().removesuffix(';'))
config['content'] = ['./generated/design.json', './app/**/*.{ts,tsx}']
config['theme']['extend']['fontFamily']['sans'] = ['var(--body-font,"DM Sans Variable",sans-serif)']
config['theme']['extend']['fontFamily']['display'] = ['var(--heading-font,"Manrope Variable",sans-serif)']
(project/'tailwind.config.cjs').write_text('module.exports = '+json.dumps(config, indent=2)+';\n')

browser_palette = {
    key: {
        'label': details['label'], 'style': details['style'],
        'modes': {
            name: {'colors': {token: config['colors'][token] for token in ('brand', 'canvas')}, 'values': config['values']}
            for name, config in details['modes'].items()
        }
    }
    for key, details in palette.items()
}
theme = theme[:split] + '})(' + json.dumps(browser_palette, ensure_ascii=False, separators=(',', ':')) + ');\n'
theme = theme.replace("const hasTheme =", """const preferences = JSON.parse(document.getElementById('rml-appearance').textContent);
  for (const [key, hex] of Object.entries(preferences.colors)) {
    const [theme, mode, token] = key.split('.');
    const selected = palettes[theme].modes[mode];
    selected.colors[token] = hex;
    selected.values['--' + token + '-rgb'] = hex.slice(1).match(/../g).map((channel) => parseInt(channel,16)).join(' ');
  }
  const hasTheme =""")
theme = theme.replace("hasTheme(read(themeKey)) ? read(themeKey) : 'cobalt'", "preferences.theme")
theme = theme.replace("validMode(read(modeKey)) ? read(modeKey) : null", "preferences.switcher && validMode(read(modeKey)) ? read(modeKey) : null")
theme = theme.replace("(preference && preference.matches ? 'dark' : 'light')", "preferences.mode")
theme = theme.replace("requested : 'cobalt'", "requested : preferences.theme")
theme = theme.replace("if (logoMatrix)", "if (logoMatrix && preferences.tintLogo)")
theme = theme.replace("Object.entries(palette.style || {}).forEach(([key, value]) => root.style.setProperty(key, value));", """Object.entries(palette.style || {}).forEach(([key, value]) => root.style.setProperty(key, value));
    root.style.setProperty('--heading-font', preferences.headingFont || (palette.style || {})['--heading-font'] || '"Manrope Variable", sans-serif');
    root.style.setProperty('--body-font', preferences.bodyFont);""")
theme = theme.replace("window.addEventListener('storage'", "if (preferences.switcher) window.addEventListener('storage'")
theme = theme.replace("const bind = () => {", "const bind = () => {\n    if (!preferences.switcher) return;")
(project/'public/appearance.js').write_text(theme)
behavior = scripts[-1].text.replace("        draftLink.click();", """        const data = Object.fromEntries(labels.map(([key]) => [key, consultationForm.elements.namedItem(key).value.trim()]));
        if (consultationForm.dataset.online === 'true') {
          consultationForm.dispatchEvent(new CustomEvent('rml:enquiry', { bubbles: true, detail: data }));
        } else if (consultationForm.dataset.online !== 'preview') {
          draftLink.click();
        } else {
          status.textContent = 'Preview mode. This enquiry will not be sent.';
        }""")
behavior = behavior.replace("        mobileMenu.classList.remove('open');", "        mobileMenu.classList.remove('open');\n        mobileMenu.querySelectorAll('details[open]').forEach((menu) => { menu.open = false; });")
navigation = '''
    const serviceMenus = [...document.querySelectorAll('details.rml-service-nav')];
    document.addEventListener('click', (event) => {
      serviceMenus.forEach((menu) => {
        if (menu.open && !menu.contains(event.target)) menu.open = false;
      });
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      const menu = serviceMenus.find((item) => item.open && item.contains(document.activeElement));
      if (menu) {
        menu.open = false;
        menu.querySelector('summary')?.focus();
      }
    });
    if (window.matchMedia('(pointer: fine)').matches && !navigator.connection?.saveData) {
      document.addEventListener('pointerover', (event) => {
        const target = event.target?.closest?.('a[data-service-link]');
        if (!target || target.dataset.prefetched) return;
        const hint = document.createElement('link');
        hint.rel = 'prefetch';
        hint.href = target.href;
        document.head.append(hint);
        target.dataset.prefetched = '1';
      }, { passive: true });
    }
'''
marker = "    const consultationForm = document.getElementById('consultationForm');"
start = behavior.index(marker)
year = behavior.index("    const year")
tail = behavior.rindex("  };")
service_behavior = behavior[:start] + navigation + behavior[year:behavior.index('\n\n', year)] + '\n' + behavior[tail:]
lazy = '''
    function whenNear(target, load) {
      if (!('IntersectionObserver' in window)) { load(); return; }
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) initialize();
      }, { rootMargin: '600px 0px' });
      let ready = false;
      const initialize = () => {
        if (ready) return;
        ready = true;
        observer.disconnect();
        target.removeEventListener('pointerdown', initialize, true);
        target.removeEventListener('focusin', initialize, true);
        load();
      };
      target.addEventListener('pointerdown', initialize, true);
      target.addEventListener('focusin', initialize, true);
      observer.observe(target);
    }
'''
behavior = behavior.replace(marker, navigation + lazy + '\n' + marker)
behavior = behavior.replace('    if (consultationForm) {','    if (consultationForm) whenNear(consultationForm, () => {',1)
behavior = behavior.replace("    }\n    // Service inclusions collapse","    });\n    // Service inclusions collapse",1)
behavior = behavior.replace(".forEach((accordion) => {",".forEach((accordion) => whenNear(accordion, () => {",1)
behavior = behavior.replace('      render({ instant: true });\n    });','      render({ instant: true });\n    }));',1)
behavior = behavior.replace(".forEach((carousel, carouselNumber) => {",".forEach((carousel, carouselNumber) => whenNear(carousel.closest('section') || carousel, () => {",1)
behavior = behavior.replace('      updateMotion();\n    });\n  };','      updateMotion();\n    }));\n  };',1)
behavior = behavior.replace("(expanded ? 'Hide ' : 'Show ') + category + ' projects'", "(expanded ? 'Show Less: ' : 'Read More: ') + category + ' projects'")
behavior = behavior.replace("(collapsed ? 'Show' : 'Hide') + ' what is included in ' + title", "(collapsed ? 'More' : 'Less') + ' about what is included in ' + title")
behavior = re.sub(
    r'const canAutoplay = \(\) =>[\s\S]*?;',
    '''const canAutoplay = () =>
        count > 1 &&
        inViewport &&
        !hovered &&
        !section.contains(document.activeElement) &&
        !reducedMotion.matches &&
        !document.hidden;''',
    behavior, count=1,
)
behavior = re.sub(
    r'(if \(canAutoplay\(\)\) timer = window\.setInterval\(\(\) => \{[\s\S]*?\}, )\d+(\);)',
    r'\g<1>3000\2', behavior, count=1,
)
name_validation = "        if (field.name === 'email' && value && field.validity.typeMismatch) {"
if 'Please use at least 2 characters for your name.' not in behavior:
    behavior = behavior.replace(name_validation, """        if (field.name === 'name' && value.length < 2) {
          return 'Please use at least 2 characters for your name.';
        }
""" + name_validation)
(project/'public/interactions.js').write_text(behavior)
(project/'public/service-interactions.js').write_text(service_behavior)
for parent in document.xpath('//script'):
    parent.drop_tree()

editable = {}
sections = {}
all_attributes = set()
def assign(key, group, kind, value, label):
    editable[key] = dict(group=group, kind=kind, value=value, label=label[:130])
    return key

def extract(element, path, group, parent_label='', svg=False):
    if not isinstance(element.tag, str):
        return None
    tag = element.tag
    svg = svg or tag == 'svg'
    attrs = dict(element.attrib)
    if tag == 'input' and attrs.get('id') == 'contact-name':
        attrs['minlength'] = '2'
    all_attributes.update(attrs)
    own_text = ' '.join(element.text_content().split())
    label = (attrs.get('aria-label') or own_text[:90] or attrs.get('alt') or attrs.get('id') or parent_label or tag)
    section_key = None
    if tag == 'section' and element.getparent().tag == 'main':
        section_key = attrs.get('id') or ('my-services' if 'service-offerings' in attrs.get('class','').split() else 'previous-work')
        group = section_key
        attrs['id'] = section_key
        heading = element.xpath('.//h1|.//h2')
        sections[group] = ' '.join(heading[0].text_content().split()) if heading else group.replace('-', ' ').title()
    if tag in ('header','footer'):
        group = tag
    attr_keys = {}
    if not svg:
        for k in ('src','href','alt','title','aria-label','placeholder','action'):
            if k not in attrs or (k=='href' and attrs[k]=='#'):
                continue
            value = attrs[k]
            if k == 'href' and group == 'my-services':
                match = re.fullmatch(r'https://raisulsmarketinglab\.com/(facebook-ads-2|google-ads|web-analytics)/?', value)
                if match:
                    value = '/' + match[1]
                    attrs[k] = value
            if k == 'href' and group == 'footer' and value == '#services':
                map_to_service = {'Meta Ads':'facebook-ads-2','Google Ads':'google-ads','GTM & GA4':'web-analytics','Conversion Tracking':'web-analytics'}
                if own_text in map_to_service:
                    value = '/' + map_to_service[own_text]
                    attrs[k] = value
            if k == 'alt' and group == 'work':
                visual_descriptions = {
                    '/assets/images/E-commerce%20Growth%20Strategy.jpg': 'Illustration of e-commerce growth strategies',
                    '/assets/images/Google%20Ads%20Strategy.svg': 'Google Ads illustration with campaign performance charts',
                    '/assets/images/Conversion%20Tracking%20Setup.webp': 'Diagram explaining how conversion events are set up in Google Analytics 4',
                }
                if attrs.get('src') in visual_descriptions:
                    value = visual_descriptions[attrs['src']]
                    attrs[k] = value
            element_classes = attrs.get('class','').split()
            if k == 'aria-label' and 'cap-card-media' in element_classes and own_text:
                value = own_text + ': ' + value
                attrs[k] = value
            if k == 'aria-label' and 'pw-read-more' in element_classes and 'Read More' not in value:
                value = 'Read More: ' + value
                attrs[k] = value
            if k == 'src' and re.match(r'^assets[/\\]', value):
                value = '/' + quote(value.replace(chr(92),'/'), safe='/')
                attrs[k] = value
            if k == 'src' and value == '/assets/images/logo.png':
                # A single field updates the header and footer logos together.
                key = 'shared.logo'
                if key not in editable:
                    assign(key, 'branding', 'image', value, 'Site logo')
            elif attrs.get('id') == 'whatsappButton' and k == 'href':
                key = assign('shared.whatsapp', 'branding', 'link', value, 'Floating WhatsApp URL')
            else:
                key = assign(path+'.'+k, group, {'src':'image','href':'link','action':'link'}.get(k,'text'), value, f'{label} · {k}')
            attr_keys[k] = key
    children = []

    def add_text(value, slot):
        if not value:
            return
        key = None
        if value.strip() and not svg and tag not in ('textarea',):
            key = assign(path+f'.t{slot}', group, 'text', value.strip(), label)
        children.append([value, key])

    add_text(element.text, 0)
    for i, child in enumerate(element):
        parsed = extract(child, f'{path}.{i}', group, label, svg)
        if parsed:
            children.append(parsed)
        add_text(child.tail, i+1)
    return {'tag':tag, 'attrs':attrs, 'fields':attr_keys, 'children':children, **({'section':section_key} if section_key else {})}

tree = []
body = document.find('body')
for i, el in enumerate(body):
    node = extract(el, f'n{i}', 'branding')
    if node:
        tree.append(node)
output = {'htmlClass': document.get('class'), 'bodyClass': body.get('class'), 'tree':tree}
for name, data in [('design',output),('fields',editable),('sections',sections),('palettes',palette)]:
    (project/'generated'/f'{name}.json').write_text(json.dumps(data, ensure_ascii=False,separators=(',', ':')))
print('Editable fields',len(editable),'sections',list(sections),'attribute types',sorted(all_attributes))
