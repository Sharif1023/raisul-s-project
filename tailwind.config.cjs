module.exports = {
  "theme": {
    "extend": {
      "colors": {
        "brand": "rgb(var(--brand-rgb) / <alpha-value>)",
        "growth": "rgb(var(--growth-rgb) / <alpha-value>)",
        "ink": "rgb(var(--ink-rgb) / <alpha-value>)",
        "paper": "rgb(var(--paper-rgb) / <alpha-value>)",
        "navy": "rgb(var(--navy-rgb) / <alpha-value>)",
        "brand-dark": "rgb(var(--brand-dark-rgb) / <alpha-value>)",
        "muted": "rgb(var(--muted-rgb) / <alpha-value>)",
        "line": "rgb(var(--line-rgb) / <alpha-value>)",
        "tint": "rgb(var(--tint-rgb) / <alpha-value>)",
        "tint-alt": "rgb(var(--tint-alt-rgb) / <alpha-value>)",
        "tint-hover": "rgb(var(--tint-hover-rgb) / <alpha-value>)",
        "button-border": "rgb(var(--button-border-rgb) / <alpha-value>)",
        "soft-border": "rgb(var(--soft-border-rgb) / <alpha-value>)",
        "index": "rgb(var(--index-rgb) / <alpha-value>)",
        "field-border": "rgb(var(--field-border-rgb) / <alpha-value>)",
        "field-bg": "rgb(var(--field-bg-rgb) / <alpha-value>)",
        "field-hover-border": "rgb(var(--field-hover-border-rgb) / <alpha-value>)",
        "field-icon": "rgb(var(--field-icon-rgb) / <alpha-value>)",
        "subtle": "rgb(var(--subtle-rgb) / <alpha-value>)",
        "secondary-border": "rgb(var(--secondary-border-rgb) / <alpha-value>)",
        "active-border": "rgb(var(--active-border-rgb) / <alpha-value>)",
        "hover-border": "rgb(var(--hover-border-rgb) / <alpha-value>)",
        "faint": "rgb(var(--faint-rgb) / <alpha-value>)",
        "portrait": "rgb(var(--portrait-rgb) / <alpha-value>)",
        "tint-quiet": "rgb(var(--tint-quiet-rgb) / <alpha-value>)",
        "form-border": "rgb(var(--form-border-rgb) / <alpha-value>)",
        "highlight": "rgb(var(--highlight-rgb) / <alpha-value>)",
        "highlight-light": "rgb(var(--highlight-light-rgb) / <alpha-value>)",
        "gradient-start": "rgb(var(--gradient-start-rgb) / <alpha-value>)",
        "body-strong": "rgb(var(--body-strong-rgb) / <alpha-value>)",
        "body": "rgb(var(--body-rgb) / <alpha-value>)",
        "growth-tint": "rgb(var(--growth-tint-rgb) / <alpha-value>)",
        "growth-light": "rgb(var(--growth-light-rgb) / <alpha-value>)",
        "growth-dark": "rgb(var(--growth-dark-rgb) / <alpha-value>)",
        "shade": "rgb(var(--shade-rgb) / <alpha-value>)",
        "growth-soft": "rgb(var(--growth-soft-rgb) / <alpha-value>)",
        "progress-highlight": "rgb(var(--progress-highlight-rgb) / <alpha-value>)",
        "canvas": "rgb(var(--canvas-rgb) / <alpha-value>)",
        "surface": "rgb(var(--surface-rgb) / <alpha-value>)",
        "surface-raised": "rgb(var(--surface-raised-rgb) / <alpha-value>)",
        "surface-hover": "rgb(var(--surface-hover-rgb) / <alpha-value>)",
        "action": "rgb(var(--action-rgb) / <alpha-value>)",
        "action-start": "rgb(var(--action-start-rgb) / <alpha-value>)",
        "action-end": "rgb(var(--action-end-rgb) / <alpha-value>)",
        "on-action": "rgb(var(--on-action-rgb) / <alpha-value>)",
        "on-brand": "rgb(var(--on-brand-rgb) / <alpha-value>)",
        "shadow": "rgb(var(--shadow-rgb) / <alpha-value>)",
        "sheen": "rgb(var(--sheen-rgb) / <alpha-value>)",
        "success-bg": "rgb(var(--success-bg-rgb) / <alpha-value>)",
        "success-text": "rgb(var(--success-text-rgb) / <alpha-value>)",
        "success-border": "rgb(var(--success-border-rgb) / <alpha-value>)",
        "error-bg": "rgb(var(--error-bg-rgb) / <alpha-value>)",
        "error-text": "rgb(var(--error-text-rgb) / <alpha-value>)",
        "error-border": "rgb(var(--error-border-rgb) / <alpha-value>)"
      },
      "fontFamily": {
        "display": [
          "var(--heading-font,\"Manrope Variable\",sans-serif)"
        ],
        "sans": [
          "var(--body-font,\"DM Sans Variable\",sans-serif)"
        ]
      },
      "screens": {
        "to1050": {
          "max": "1050px"
        },
        "to950": {
          "max": "950px"
        },
        "to850": {
          "max": "850px"
        },
        "to767": {
          "max": "767px"
        },
        "under640": {
          "raw": "(width < 640px)"
        },
        "to600": {
          "max": "600px"
        },
        "from1100": {
          "min": "1100px"
        }
      },
      "keyframes": {},
      "animation": {}
    }
  },
  "content": [
    "./components/**/*.{ts,tsx}",
    "./generated/design.json",
    "./app/**/*.{ts,tsx}"
  ]
};
