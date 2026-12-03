# Content-Security-Policy (CSP) Deployment & Rollout Guide

## 1. Architecture & Threat Model

Smaran separates the architecture into:
1. **JSON REST API (`apps/api`)**:
   - Strictly handles JSON payloads and file uploads. Never renders HTML pages to user browsers.
   - Protected by the strict JSON API CSP header on all responses:
     ```http
     Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'
     ```
   - This prevents any browser from executing scripts, loading external resources, or framing API responses even if an attacker tricks a browser into navigating directly to an API endpoint.

2. **Single-Page Application Web Host (`apps/web` & `apps/admin`)**:
   - Built via Vite + React + Tailwind CSS.
   - Employs KaTeX for dynamic mathematical formulas and expressions ($\LaTeX$).
   - Must safely balance script execution restrictions while accommodating inline KaTeX styles and mathematical web fonts.

---

## 2. Web Application CSP Directives

The production CSP policy for the Web App host:

```http
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https:; connect-src 'self' https://api.smaran.app wss://api.smaran.app; frame-ancestors 'none'; base-uri 'self'; form-action 'self';
```

### Directive Justification
- `default-src 'self'`: Restricts all fallbacks to the application's own origin.
- `script-src 'self'`: Vite hashes all production bundle chunks (`/assets/index-[hash].js`), allowing only first-party scripts. Inline eval is completely disabled.
- `style-src 'self' 'unsafe-inline'`: Required for:
  1. **Tailwind CSS dynamic variables** (e.g. `--app-header-h`, dynamic grid heights).
  2. **KaTeX mathematical layout engine**, which positions sub/superscripts, fraction lines, and root radicals via inline SVG and CSS transforms.
- `font-src 'self' data:`: Required to load KaTeX symbol fonts (`KaTeX_Main`, `KaTeX_Math`, `KaTeX_Size1-4`, `KaTeX_AMS`) without network roundtrip failures.
- `img-src 'self' data: blob: https:`: Allows student-uploaded handwritten note images (object URLs/blobs), SVG avatars, and exam figures.
- `connect-src 'self' https://api.smaran.app wss://api.smaran.app`: Restricts XHR/fetch network requests exclusively to the Smaran API origin.
- `frame-ancestors 'none'`: Prevents clickjacking attacks by forbidding any framing (supplements `X-Frame-Options: DENY`).
- `base-uri 'self'`: Prevents unauthorized `<base>` tag injection attacks.
- `form-action 'self'`: Prevents form posts to untrusted external domains.

---

## 3. Safe Rollout Plan (Two-Phase Strategy)

To guarantee zero disruption to students during live study sessions, deploy CSP in two phased stages:

### Phase 1: Report-Only Monitoring (Days 1–14)
Deploy using `Content-Security-Policy-Report-Only` with a report-to endpoint:
```http
Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https:; connect-src 'self' https://api.smaran.app wss://api.smaran.app; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; report-uri /api/csp-report;
```
- Observe incoming reports for edge cases (e.g. browser extensions, mobile webview quirks).
- Validate that KaTeX math renders properly across iOS Safari, Android Chrome, and Windows/Mac desktop browsers.

### Phase 2: Enforcement (Day 15 onwards)
Switch header name to `Content-Security-Policy`.

---

## 4. Deployment Platform Configurations

### A. Nginx
Add to your `/etc/nginx/conf.d/smaran.conf` inside the server block for static assets:
```nginx
server {
    server_name smaran.app www.smaran.app;
    root /var/www/smaran/apps/web/dist;
    index index.html;

    # Security headers
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https:; connect-src 'self' https://api.smaran.app wss://api.smaran.app; frame-ancestors 'none'; base-uri 'self'; form-action 'self';" always;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### B. Cloudflare Pages
Create or add to `apps/web/public/_headers`:
```
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https:; connect-src 'self' https://api.smaran.app wss://api.smaran.app; frame-ancestors 'none'; base-uri 'self'; form-action 'self';
```

### C. Netlify
Create or add to `apps/web/public/_headers`:
```
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https:; connect-src 'self' https://api.smaran.app wss://api.smaran.app; frame-ancestors 'none'; base-uri 'self'; form-action 'self';
```

