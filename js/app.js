(() => {
  'use strict';

  /* ========================================================================
     Shared Data & FX Assumptions
     ======================================================================== */
  const FX_RATES = {
    USD: { rateToUSD: 1.0, symbol: '$', label: '1 USD = 1.0000 USD' },
    GBP: { rateToUSD: 1.274, symbol: '£', label: '1 GBP = 1.2740 USD' },
    EUR: { rateToUSD: 1.086, symbol: '€', label: '1 EUR = 1.0860 USD' },
    CAD: { rateToUSD: 0.732, symbol: 'CA$', label: '1 CAD = 0.7320 USD' },
    AUD: { rateToUSD: 0.658, symbol: 'A$', label: '1 AUD = 0.6580 USD' }
  };

  const FEATURE_FX_PAIRS = {
    GBP_USD: '1 GBP = 1.2740 USD · 0% FX Markup · Rate locked upfront',
    EUR_USD: '1 EUR = 1.0860 USD · 0% FX Markup · Rate locked upfront',
    USD_NGN: '1 USD = 1,542.50 NGN · 0% FX Markup · Instant local rail',
    USD_USDC: '1 USD = 1.0000 USDC · 0% FX Markup · Settled in < 10 min'
  };

  const REMINDER_MESSAGES = {
    before:
      '"Hi Northbridge Studio — friendly heads-up that Invoice #PP-2048 ($2,400.00) is due in 3 days. Pay in two taps with card, Apple Pay, or bank transfer: pay.pulsepay.io/northbridge"',
    due:
      '"Hi Northbridge Studio — Invoice #PP-2048 ($2,400.00) is due today. Complete payment in two taps with zero account required: pay.pulsepay.io/northbridge"'
  };

  const LEGAL_CONTENT = {
    security: {
      eyebrow: 'SECURITY & COMPLIANCE',
      title: 'PCI-DSS Level 1 Infrastructure',
      html: `
        <div class="info-article">
          <p>PulsePay operates on PCI-DSS Level 1 certified payment infrastructure with end-to-end TLS 1.3 transport encryption and hardware-backed tokenization.</p>
          <h3>How client card data is protected</h3>
          <p>Raw card numbers never touch PulsePay application servers or freelancer devices. All Visa and Mastercard transactions pass through 3D Secure 2 verification and real-time velocity fraud checks prior to settlement.</p>
          <h3>Zero-signup client security</h3>
          <p>Clients authenticate directly via Apple Pay biometrics, bank-issued 3DS2 prompts, or signed USDC wallet transfers without storing passwords on PulsePay.</p>
        </div>
      `
    },
    terms: {
      eyebrow: 'LEGAL · PRE-LAUNCH DRAFT',
      title: 'Terms of Service',
      html: `
        <div class="info-article">
          <p>PulsePay provides cross-border hosted payment links, automated invoicing reminders, and payout routing for independent workers and boutique studios.</p>
          <h3>1. Pricing & Transaction Fees</h3>
          <p>Starter accounts carry $0 monthly minimum and a flat 1.5% fee deducted per completed transaction. Optional Studio plans add $29/month for custom checkout domains and multi-user permissions.</p>
          <h3>2. Settlement Windows</h3>
          <p>Card, Apple Pay, and USDC payments settle in under 10 minutes after clearing risk checks. ACH and SEPA bank transfers settle within 1 business day.</p>
        </div>
      `
    },
    privacy: {
      eyebrow: 'LEGAL · DATA PROTECTION',
      title: 'Privacy Policy',
      html: `
        <div class="info-article">
          <p>PulsePay collects only the information needed to issue payment links, verify payout recipients under KYC/AML rules, and generate tax-ready invoices and CSV ledgers.</p>
          <h3>Client Privacy</h3>
          <p>Clients paying a PulsePay link are never enrolled in marketing lists and do not create a PulsePay account to complete checkout.</p>
          <h3>Contact</h3>
          <p>Privacy requests and data exports are handled by a real person at <strong>hello@pulsepay.io</strong>.</p>
        </div>
      `
    },
    dispute: {
      eyebrow: 'LEGAL · DISPUTE POLICY',
      title: 'Dispute & Chargeback Protection Policy',
      html: `
        <div class="info-article">
          <p>Every card transaction processed via PulsePay is screened with 3D Secure 2 and automated risk scoring before payout release.</p>
          <h3>How disputes are handled</h3>
          <p>When a cardholder files a dispute, PulsePay places a temporary hold strictly on the disputed invoice amount—never freezing your broader account balance—and compiles your timestamped payment link logs, IP/device verification, 3DS2 liability shift tokens, and attached invoice metadata into a formal representment packet.</p>
          <h3>Pre-launch confirmation note</h3>
          <p>Final dispute fee schedules and chargeback coverage limits are confirmed by the PulsePay compliance team prior to production launch.</p>
        </div>
      `
    }
  };

  /* ========================================================================
     Utilities
     ======================================================================== */
  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  const ALLOWED_DOMAINS = new Set(['pay.pulsepay.io', 'pay.yourstudio.com']);
  const ALLOWED_RAILS = new Set([
    'Local Bank (1 business day)',
    'USDC Wallet (< 10 min)',
    'Local Bank / USDC'
  ]);

  const sanitizeSlug = (str) =>
    String(str || 'client-invoice')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'client-invoice';

  const sanitizeText = (str, fallback, maxLen = 64) => {
    const cleaned = String(str ?? '')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, maxLen);
    return cleaned || fallback;
  };

  const sanitizeInvoice = (raw = {}) => {
    const rawId = String(raw.id || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
    const id = /^PP-[A-Z0-9]{2,12}$/.test(rawId) ? rawId : 'PP-2055';
    const rawAmt = Number(raw.amountUSD);
    const amountUSD = Number.isFinite(rawAmt) ? Math.min(100000, Math.max(10, rawAmt)) : 2400;
    const currency = hasOwn(FX_RATES, raw.currency) ? raw.currency : 'GBP';
    const domain = ALLOWED_DOMAINS.has(raw.domain) ? raw.domain : 'pay.pulsepay.io';
    const rail = ALLOWED_RAILS.has(raw.rail) ? raw.rail : 'USDC Wallet (< 10 min)';
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.dueDate || ''))
      ? String(raw.dueDate)
      : '2026-12-21';

    return {
      id,
      studio: sanitizeText(raw.studio, 'Northbridge Studio', 64),
      client: sanitizeText(raw.client, 'Atelier Berlin', 64),
      slug: sanitizeSlug(raw.slug),
      domain,
      amountUSD,
      currency,
      rail,
      dueDate,
      reminders: Boolean(raw.reminders)
    };
  };

  const sanitizeCsvCell = (cell) => {
    const str = String(cell ?? '').replace(/\r?\n/g, ' ');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const formatCurrency = (val, currency = 'USD') => {
    const symbols = { USD: '$', GBP: '£', EUR: '€', CAD: 'CA$', AUD: 'A$' };
    const sym = hasOwn(symbols, currency) ? symbols[currency] : '$';
    const num = Number.isFinite(Number(val)) ? Number(val) : 0;
    return `${sym}${num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  };

  const clampAmount = (val) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 3000;
    return Math.min(50000, Math.max(100, n));
  };

  const getSavingsEquivalent = (saved) => {
    if (saved <= 0) return 'Includes Visa, Mastercard & Apple Pay link';
    if (saved < 35) return '≈ 1 month of Figma or Notion';
    if (saved < 80) return '≈ 3 months of studio software';
    if (saved < 160) return '≈ 5 months of Figma & Notion';
    if (saved < 400) return '≈ 1 year of domain & cloud hosting';
    if (saved < 900) return '≈ 1 round-trip regional flight';
    return '≈ 1 month of studio rent or equipment';
  };

  const toastEl = document.getElementById('app-toast');
  let toastTimer = null;
  const showToast = (msg) => {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3000);
  };

  /* ========================================================================
     1. Navigation & Mobile Drawer
     ======================================================================== */
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileDrawer = document.getElementById('mobile-drawer');

  if (mobileMenuBtn && mobileDrawer) {
    mobileMenuBtn.addEventListener('click', () => {
      const isOpen = mobileMenuBtn.getAttribute('aria-expanded') === 'true';
      mobileMenuBtn.setAttribute('aria-expanded', String(!isOpen));
      mobileDrawer.hidden = isOpen;
    });

    mobileDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
        mobileDrawer.hidden = true;
      });
    });
  }

  // Highlight active nav link on scroll
  const navLinks = Array.from(document.querySelectorAll('.nav-pill .nav-link'));
  const trackedSections = ['features', 'how-it-works', 'pricing', 'faq']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  if ('IntersectionObserver' in window && trackedSections.length) {
    const navObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const targetHref = `#${entry.target.id}`;
            navLinks.forEach((a) => {
              a.classList.toggle('is-active', a.getAttribute('href') === targetHref);
            });
          }
        });
      },
      { rootMargin: '-35% 0px -55% 0px' }
    );
    trackedSections.forEach((sec) => navObserver.observe(sec));
  }

  /* ========================================================================
     2. Synchronized Fee Calculators (Hero + Section 5)
     ======================================================================== */
  const state = {
    amount: 3000,
    wireFee: 35,
    wireFx: 4.0,
    provider: 'wire',
    activeInvoice: {
      id: 'PP-2048',
      studio: 'Northbridge Studio',
      client: 'London Client',
      slug: 'northbridge',
      domain: 'pay.pulsepay.io',
      amountUSD: 2400,
      currency: 'GBP',
      rail: 'Local Bank / USDC',
      dueDate: '2026-12-18',
      reminders: true
    }
  };

  const heroAmountInput = document.getElementById('hero-invoice-input');
  const heroSavingsEl = document.getElementById('hero-savings-amount');
  const heroInvoiceDisplay = document.getElementById('hero-invoice-display');

  const calcAmountInput = document.getElementById('calc-amount-input');
  const calcSlider = document.getElementById('calc-amount-slider');
  const wireFeeInput = document.getElementById('wire-fee-input');
  const wireFxInput = document.getElementById('wire-fx-input');

  const calcPpNet = document.getElementById('calc-pp-net');
  const calcPpMeta = document.getElementById('calc-pp-meta');
  const calcCompLabel = document.getElementById('calc-comp-label');
  const calcCompNet = document.getElementById('calc-comp-net');
  const calcCompMeta = document.getElementById('calc-comp-meta');
  const calcSavingsLabel = document.getElementById('calc-savings-label');
  const calcSavingsEq = document.getElementById('calc-savings-eq');
  const calcSavingsValue = document.getElementById('calc-savings-value');
  const providerCards = Array.from(document.querySelectorAll('.competitor-card'));

  const computeCompetitor = (provider, amount, wireFee, wireFx) => {
    switch (provider) {
      case 'stripe': {
        const fee = amount * 0.049 + 0.3;
        return {
          label: "STRIPE INT'L (4.9% + $0.30)",
          fee,
          net: Math.max(0, amount - fee),
          speed: '2–7 business days'
        };
      }
      case 'paypal': {
        const fee = amount * 0.0799 + 0.49;
        return {
          label: 'PAYPAL BUSINESS (4.49% + 3.5% FX)',
          fee,
          net: Math.max(0, amount - fee),
          speed: '1–3 business days'
        };
      }
      case 'wise': {
        const fee = amount * 0.008;
        return {
          label: 'WISE TRANSFER (0.8% BANK ONLY)',
          fee,
          net: Math.max(0, amount - fee),
          speed: 'Bank-only · no card/Apple Pay'
        };
      }
      case 'wire':
      default: {
        const fee = amount * (wireFx / 100) + wireFee;
        return {
          label: `BANK WIRE (${wireFx.toFixed(1)}% + $${wireFee})`,
          fee,
          net: Math.max(0, amount - fee),
          speed: '3–5 business days'
        };
      }
    }
  };

  const updateSliderFill = () => {
    if (!calcSlider) return;
    const min = Number(calcSlider.min) || 100;
    const max = Number(calcSlider.max) || 50000;
    const pct = ((state.amount - min) / (max - min)) * 100;
    calcSlider.style.background = `linear-gradient(to right, #2563EB 0%, #2563EB ${pct}%, #FFFFFF ${pct}%, #FFFFFF 100%)`;
  };

  const renderCalculators = (source) => {
    const amt = clampAmount(state.amount);
    const wireFee = Math.max(0, Number(state.wireFee) || 0);
    const wireFx = Math.max(0, Number(state.wireFx) || 0);

    const ppFee = amt * 0.015;
    const ppNet = amt - ppFee;

    // Hero always compares against wire so hero message stays consistent
    const wireComp = computeCompetitor('wire', amt, wireFee, wireFx);
    const heroDiff = ppNet - wireComp.net;

    if (heroSavingsEl) {
      heroSavingsEl.textContent =
        heroDiff >= 0
          ? `${formatCurrency(heroDiff)} more`
          : `${formatCurrency(Math.abs(heroDiff))} less`;
    }
    if (heroInvoiceDisplay) {
      heroInvoiceDisplay.textContent = `$${amt.toLocaleString('en-US')}`;
    }

    // Section 5 Calculator compares against active selected provider
    const comp = computeCompetitor(state.provider, amt, wireFee, wireFx);
    const diff = ppNet - comp.net;

    if (calcPpNet) calcPpNet.textContent = formatCurrency(ppNet);
    if (calcPpMeta) calcPpMeta.textContent = `${formatCurrency(ppFee)} fee · < 10 min payout`;
    if (calcCompLabel) calcCompLabel.textContent = comp.label;
    if (calcCompNet) calcCompNet.textContent = formatCurrency(comp.net);
    if (calcCompMeta) calcCompMeta.textContent = `${formatCurrency(comp.fee)} lost · ${comp.speed}`;

    if (calcSavingsLabel && calcSavingsValue && calcSavingsEq) {
      if (diff >= 0) {
        calcSavingsLabel.textContent = 'You keep with PulsePay';
        calcSavingsValue.textContent = `+${formatCurrency(diff)} saved`;
        calcSavingsEq.textContent = getSavingsEquivalent(diff);
      } else {
        calcSavingsLabel.textContent = 'Card & Apple Pay convenience spread';
        calcSavingsValue.textContent = `${formatCurrency(Math.abs(diff))} vs bank-only`;
        calcSavingsEq.textContent = 'PulsePay adds instant card, Apple Pay & USDC checkout';
      }
    }

    // Sync inputs without overwriting active focused field mid-edit
    if (source !== 'hero' && heroAmountInput) heroAmountInput.value = String(amt);
    if (source !== 'calcInput' && calcAmountInput) calcAmountInput.value = String(amt);
    if (source !== 'slider' && calcSlider) calcSlider.value = String(amt);
    updateSliderFill();
  };

  if (heroAmountInput) {
    heroAmountInput.addEventListener('input', (e) => {
      const raw = Number(e.target.value);
      if (Number.isFinite(raw) && raw > 0) {
        state.amount = Math.min(50000, raw);
        renderCalculators('hero');
      }
    });
    heroAmountInput.addEventListener('blur', () => {
      state.amount = clampAmount(heroAmountInput.value);
      renderCalculators('blur');
    });
  }

  if (calcAmountInput) {
    calcAmountInput.addEventListener('input', (e) => {
      const raw = Number(e.target.value);
      if (Number.isFinite(raw) && raw > 0) {
        state.amount = Math.min(50000, raw);
        renderCalculators('calcInput');
      }
    });
    calcAmountInput.addEventListener('blur', () => {
      state.amount = clampAmount(calcAmountInput.value);
      renderCalculators('blur');
    });
  }

  if (calcSlider) {
    calcSlider.addEventListener('input', (e) => {
      state.amount = clampAmount(e.target.value);
      renderCalculators('slider');
    });
  }

  if (wireFeeInput) {
    wireFeeInput.addEventListener('input', (e) => {
      state.wireFee = Math.max(0, Number(e.target.value) || 0);
      renderCalculators('assumptions');
    });
  }

  if (wireFxInput) {
    wireFxInput.addEventListener('input', (e) => {
      state.wireFx = Math.max(0, Number(e.target.value) || 0);
      renderCalculators('assumptions');
    });
  }

  providerCards.forEach((card) => {
    card.addEventListener('click', () => {
      const provider = card.dataset.provider || 'wire';
      state.provider = provider;
      providerCards.forEach((c) => {
        const active = c === card;
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-pressed', String(active));
      });
      renderCalculators('provider');
    });
  });

  renderCalculators('init');

  /* ========================================================================
     3. Hero Interactive Invoice Card (#PP-2048) & Offscreen Pause
     ======================================================================== */
  const heroCard = document.getElementById('hero-invoice-card');
  const heroStatusText = document.getElementById('hero-status-text');
  const heroCardAmount = document.getElementById('hero-card-amount');
  const heroCardFeeTag = document.getElementById('hero-card-fee-tag');
  const heroCardElapsed = document.getElementById('hero-card-elapsed');
  const heroCardPaidVia = document.getElementById('hero-card-paid-via');
  const heroReplayBtn = document.getElementById('hero-replay-btn');

  let heroTimers = [];
  let heroIsVisible = true;

  const clearHeroTimers = () => {
    heroTimers.forEach((t) => clearTimeout(t));
    heroTimers = [];
  };

  const applyHeroStage = (stage) => {
    if (!heroCard) return;
    heroCard.dataset.state = stage.state;
    if (heroStatusText) heroStatusText.textContent = stage.badge;
    if (heroCardAmount) heroCardAmount.textContent = stage.amount;
    if (heroCardFeeTag) heroCardFeeTag.textContent = stage.fee;
    if (heroCardElapsed) heroCardElapsed.textContent = stage.elapsed;
    if (heroCardPaidVia) heroCardPaidVia.textContent = stage.paidVia;
  };

  const HERO_STAGES = [
    {
      state: 'pending',
      badge: 'PENDING PAYMENT',
      amount: '$2,400.00',
      fee: '1.5% FLAT FEE',
      elapsed: '· Awaiting client tap',
      paidVia: 'Link opened in London',
      delay: 0
    },
    {
      state: 'authorizing',
      badge: 'CLIENT TAPPED APPLE PAY',
      amount: '$2,400.00',
      fee: '3DS2 VERIFIED',
      elapsed: '· 1m 08s',
      paidVia: 'Apple Pay · GBP → USD',
      delay: 950
    },
    {
      state: 'locking',
      badge: 'FX LOCKED · 0% MARKUP',
      amount: '$2,400.00',
      fee: '1 GBP = 1.2740 USD',
      elapsed: '· 2m 45s',
      paidVia: 'Apple Pay · GBP → USD',
      delay: 1950
    },
    {
      state: 'settled',
      badge: 'SETTLED IN 4M 12S',
      amount: '$2,400.00',
      fee: '1.5% FLAT FEE',
      elapsed: '· 4m 12s',
      paidVia: 'Apple Pay · GBP → USD',
      delay: 3000
    }
  ];

  const playHeroSequence = () => {
    clearHeroTimers();
    if (!heroIsVisible) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      applyHeroStage(HERO_STAGES[3]);
      return;
    }
    HERO_STAGES.forEach((stage) => {
      const id = setTimeout(() => {
        if (heroIsVisible) applyHeroStage(stage);
      }, stage.delay);
      heroTimers.push(id);
    });
  };

  if (heroReplayBtn) {
    heroReplayBtn.addEventListener('click', () => {
      heroIsVisible = true;
      playHeroSequence();
    });
  }

  // Pause hero animation & marquee when offscreen (per brief)
  const marqueeViewport = document.getElementById('marquee-viewport');
  if ('IntersectionObserver' in window) {
    if (heroCard) {
      const heroObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            heroIsVisible = entry.isIntersecting;
            if (!entry.isIntersecting) {
              clearHeroTimers();
            }
          });
        },
        { threshold: 0.1 }
      );
      heroObserver.observe(heroCard);
    }

    if (marqueeViewport) {
      const marqueeObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            marqueeViewport.classList.toggle('is-paused', !entry.isIntersecting);
          });
        },
        { threshold: 0.05 }
      );
      marqueeObserver.observe(marqueeViewport);
    }
  }

  /* ========================================================================
     4. Core Feature Disclosures & Mini Interactive Demos
     ======================================================================== */
  document.querySelectorAll('.feature-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const card = trigger.closest('.feature-card');
      const panelId = trigger.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!card || !panel) return;

      const expanded = trigger.getAttribute('aria-expanded') === 'true';
      trigger.setAttribute('aria-expanded', String(!expanded));
      card.classList.toggle('is-open', !expanded);
      panel.hidden = expanded;
    });
  });

  // Feature 2: Live FX pair switcher
  const fxReadout = document.getElementById('fx-lock-readout');
  document.querySelectorAll('[data-fx-pair]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.fxPair;
      document.querySelectorAll('[data-fx-pair]').forEach((b) => b.classList.toggle('is-active', b === btn));
      if (fxReadout && key && hasOwn(FEATURE_FX_PAIRS, key)) {
        fxReadout.textContent = FEATURE_FX_PAIRS[key];
      }
    });
  });

  // Feature 3: Autopilot reminder stage preview
  const reminderSampleText = document.getElementById('reminder-sample-text');
  document.querySelectorAll('[data-reminder]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stage = btn.dataset.reminder;
      document.querySelectorAll('[data-reminder]').forEach((b) => b.classList.toggle('is-active', b === btn));
      if (reminderSampleText && stage && hasOwn(REMINDER_MESSAGES, stage)) {
        reminderSampleText.textContent = REMINDER_MESSAGES[stage];
      }
    });
  });

  /* ========================================================================
     5. FAQ Accordion
     ======================================================================== */
  document.querySelectorAll('.faq-trigger').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.faq-item');
      const answerId = btn.getAttribute('aria-controls');
      const answer = answerId ? document.getElementById(answerId) : null;
      if (!item || !answer) return;

      const isExpanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!isExpanded));
      item.classList.toggle('is-open', !isExpanded);
      answer.hidden = isExpanded;
    });
  });

  /* ========================================================================
     6. Modals Management (Builder, Checkout Simulator, Info/PDF)
     ======================================================================== */
  let lastFocusedEl = null;

  const closeAllModals = () => {
    document.querySelectorAll('.modal-backdrop').forEach((m) => {
      m.hidden = true;
    });
    document.body.style.overflow = '';
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
      lastFocusedEl = null;
    }
  };

  const openModal = (modalEl) => {
    if (!modalEl) return;
    lastFocusedEl = document.activeElement;
    document.querySelectorAll('.modal-backdrop').forEach((m) => {
      m.hidden = m !== modalEl;
    });
    document.body.style.overflow = 'hidden';
    const focusTarget = modalEl.querySelector('input, button, select');
    if (focusTarget) focusTarget.focus();
  };

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAllModals();
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const openBackdrop = Array.from(document.querySelectorAll('.modal-backdrop')).find((m) => !m.hidden);
      if (openBackdrop) closeAllModals();
    }
  });

  /* ========================================================================
     7. 30-Second Payment Link Builder
     ======================================================================== */
  const builderModal = document.getElementById('builder-modal');
  const heroEmailInput = document.getElementById('hero-email-input');
  const heroSignupForm = document.getElementById('hero-signup-form');
  const builderRouteBadge = document.getElementById('builder-route-badge');
  const builderEmailInput = document.getElementById('builder-email');
  const builderStudioInput = document.getElementById('builder-studio');
  const builderClientInput = document.getElementById('builder-client');
  const builderSlugInput = document.getElementById('builder-slug');
  const builderSlugLabel = document.getElementById('builder-slug-label');
  const builderAmountInput = document.getElementById('builder-amount');
  const builderCurrencySelect = document.getElementById('builder-currency');
  const builderRailSelect = document.getElementById('builder-rail');
  const builderDueInput = document.getElementById('builder-due');
  const builderRemindersCheck = document.getElementById('builder-reminders');
  const builderForm = document.getElementById('link-builder-form');

  const previewStatusBadge = document.getElementById('preview-status-badge');
  const previewGeneratedUrl = document.getElementById('preview-generated-url');
  const previewGross = document.getElementById('preview-gross');
  const previewFx = document.getElementById('preview-fx');
  const previewFee = document.getElementById('preview-fee');
  const previewNet = document.getElementById('preview-net');
  const previewReminderNote = document.getElementById('preview-reminder-note');
  const savedLinksPanel = document.getElementById('saved-links-panel');
  const savedLinksList = document.getElementById('saved-links-list');

  let builderPlan = 'starter';

  // Default due date to +7 days
  if (builderDueInput && !builderDueInput.value) {
    const due = new Date();
    due.setDate(due.getDate() + 7);
    builderDueInput.value = due.toISOString().split('T')[0];
  }

  const getSavedLinks = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem('pulsepay_demo_links') || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.slice(0, 5).map((item) => sanitizeInvoice(item));
    } catch {
      return [];
    }
  };

  const buildShareableUrl = (invoice) => {
    const base = window.location.href.split('?')[0].split('#')[0];
    const params = new URLSearchParams({
      pay: invoice.slug,
      id: invoice.id,
      studio: invoice.studio,
      client: invoice.client,
      domain: invoice.domain,
      amount: String(invoice.amountUSD),
      currency: invoice.currency,
      rail: invoice.rail,
      due: invoice.dueDate
    });
    return `${base}?${params.toString()}`;
  };

  const copyInvoiceLink = async (invoice) => {
    const shareUrl = buildShareableUrl(invoice);
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(`Copied working link for ${invoice.domain}/${invoice.slug} — paste in any tab to test`);
    } catch {
      showToast(`Interactive URL ready: ${shareUrl}`);
    }
  };

  const getCurrentBuilderInvoice = () => {
    const slug = sanitizeSlug(builderSlugInput?.value);
    const domain = builderPlan === 'studio' ? 'pay.yourstudio.com' : 'pay.pulsepay.io';
    return sanitizeInvoice({
      id: state.activeInvoice.id || 'PP-2055',
      studio: builderStudioInput?.value,
      client: builderClientInput?.value,
      slug,
      domain,
      amountUSD: builderAmountInput?.value,
      currency: builderCurrencySelect?.value,
      rail: builderRailSelect?.value,
      dueDate: builderDueInput?.value,
      reminders: Boolean(builderRemindersCheck?.checked)
    });
  };

  const renderSavedLinks = () => {
    const items = getSavedLinks();
    if (!savedLinksPanel || !savedLinksList) return;
    if (!items.length) {
      savedLinksPanel.hidden = true;
      savedLinksList.replaceChildren();
      return;
    }
    savedLinksPanel.hidden = false;
    const fragment = document.createDocumentFragment();

    items.slice(0, 3).forEach((item) => {
      const li = document.createElement('li');
      li.className = 'saved-link-item';

      const label = document.createElement('span');
      label.textContent = `${item.domain}/${item.slug} · ${formatCurrency(item.amountUSD)}`;

      const actions = document.createElement('span');
      actions.className = 'saved-link-actions';

      const copySavedBtn = document.createElement('button');
      copySavedBtn.type = 'button';
      copySavedBtn.className = 'btn-copy-ghost';
      copySavedBtn.textContent = 'Copy';
      copySavedBtn.addEventListener('click', () => copyInvoiceLink(item));

      const openSavedBtn = document.createElement('button');
      openSavedBtn.type = 'button';
      openSavedBtn.className = 'btn-copy';
      openSavedBtn.textContent = 'Open';
      openSavedBtn.addEventListener('click', () => {
        state.activeInvoice = item;
        openCheckoutSimulator(item);
      });

      actions.append(copySavedBtn, openSavedBtn);
      li.append(label, actions);
      fragment.appendChild(li);
    });

    savedLinksList.replaceChildren(fragment);
  };

  const updateBuilderPreview = () => {
    const rawAmt = Number(builderAmountInput?.value);
    const amountUSD = Number.isFinite(rawAmt) ? Math.min(100000, Math.max(10, rawAmt)) : 2400;
    const rawCurrency = builderCurrencySelect?.value || 'GBP';
    const currency = hasOwn(FX_RATES, rawCurrency) ? rawCurrency : 'GBP';
    const fx = FX_RATES[currency];
    const clientLocalAmount = amountUSD / fx.rateToUSD;
    const feeUSD = amountUSD * 0.015;
    const netUSD = amountUSD - feeUSD;
    const slug = sanitizeSlug(builderSlugInput?.value);
    const domain = builderPlan === 'studio' ? 'pay.yourstudio.com' : 'pay.pulsepay.io';
    const emailVal = (builderEmailInput?.value || '').trim();

    if (builderRouteBadge) {
      builderRouteBadge.textContent = emailVal
        ? `app.pulsepay.io/signup?email=${encodeURIComponent(emailVal)}&plan=${builderPlan}`
        : `app.pulsepay.io/signup?plan=${builderPlan}`;
    }

    if (builderSlugLabel) {
      builderSlugLabel.textContent = `Link Handle (${domain}/...)`;
    }
    if (previewGeneratedUrl) {
      previewGeneratedUrl.textContent = `${domain}/${slug}`;
    }
    if (previewGross) {
      previewGross.textContent = `${formatCurrency(clientLocalAmount, currency)} (${currency})`;
    }
    if (previewFx) {
      previewFx.textContent = `${fx.label} (0% markup)`;
    }
    if (previewFee) {
      previewFee.textContent = `-${formatCurrency(feeUSD)}`;
    }
    if (previewNet) {
      previewNet.textContent = formatCurrency(netUSD);
    }
    if (previewReminderNote) {
      const remText = builderRemindersCheck?.checked
        ? 'Autopilot reminders active (3d before & due date)'
        : 'Manual reminders';
      const railText = builderRailSelect?.value || 'USDC Wallet (< 10 min)';
      previewReminderNote.textContent = `${remText} · ${railText}`;
    }
  };

  const setBuilderPlan = (plan) => {
    builderPlan = plan === 'studio' ? 'studio' : 'starter';
    document.querySelectorAll('[data-builder-plan]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.builderPlan === builderPlan);
    });
    updateBuilderPreview();
  };

  document.querySelectorAll('[data-builder-plan]').forEach((btn) => {
    btn.addEventListener('click', () => setBuilderPlan(btn.dataset.builderPlan));
  });

  [
    builderEmailInput,
    builderStudioInput,
    builderClientInput,
    builderSlugInput,
    builderAmountInput,
    builderCurrencySelect,
    builderRailSelect,
    builderDueInput,
    builderRemindersCheck
  ].forEach((el) => {
    if (el) el.addEventListener('input', updateBuilderPreview);
  });

  if (builderClientInput && builderSlugInput) {
    builderClientInput.addEventListener('input', () => {
      builderSlugInput.value = sanitizeSlug(builderClientInput.value);
      updateBuilderPreview();
    });
  }

  const openBuilderModal = (plan = 'starter', prefillEmail = '') => {
    if (builderEmailInput) {
      const email = prefillEmail || (heroEmailInput?.value || '').trim();
      if (email) builderEmailInput.value = email;
    }
    setBuilderPlan(plan);
    renderSavedLinks();
    openModal(builderModal);
  };

  document.querySelectorAll('[data-open-builder]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openBuilderModal(btn.dataset.plan || 'starter');
    });
  });

  if (heroSignupForm) {
    heroSignupForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const email = (heroEmailInput?.value || '').trim();
      openBuilderModal('starter', email);
    });
  }

  if (builderForm) {
    builderForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const current = getCurrentBuilderInvoice();
      const newInvoice = sanitizeInvoice({
        ...current,
        id: `PP-${Math.floor(2050 + Math.random() * 7900)}`
      });
      state.activeInvoice = newInvoice;
      if (previewStatusBadge) previewStatusBadge.textContent = 'LIVE LINK GENERATED · READY TO SHARE';

      try {
        const existing = getSavedLinks();
        existing.unshift(newInvoice);
        localStorage.setItem('pulsepay_demo_links', JSON.stringify(existing.slice(0, 5)));
      } catch {
        // Ignore storage quota errors in private browsing
      }
      renderSavedLinks();
      showToast(`Created ${newInvoice.domain}/${newInvoice.slug}`);
    });
  }

  const copyBtn = document.getElementById('copy-generated-url');
  if (copyBtn && previewGeneratedUrl) {
    copyBtn.addEventListener('click', () => {
      const inv = getCurrentBuilderInvoice();
      state.activeInvoice = inv;
      copyInvoiceLink(inv);
    });
  }

  if (previewGeneratedUrl) {
    previewGeneratedUrl.addEventListener('click', () => {
      const inv = getCurrentBuilderInvoice();
      state.activeInvoice = inv;
      openCheckoutSimulator(inv);
    });
  }

  /* ========================================================================
     8. Zero-Signup Two-Tap Client Checkout Simulator
     ======================================================================== */
  const checkoutModal = document.getElementById('checkout-modal');
  const checkoutInvoiceId = document.getElementById('checkout-invoice-id');
  const checkoutModalTitle = document.getElementById('checkout-modal-title');
  const checkoutLinkDisplay = document.getElementById('checkout-link-display');
  const checkoutAmountDue = document.getElementById('checkout-amount-due');
  const checkoutFxLock = document.getElementById('checkout-fx-lock');
  const checkoutPaymentStage = document.getElementById('checkout-payment-stage');
  const checkoutSettledStage = document.getElementById('checkout-settled-stage');
  const checkoutSettledCopy = document.getElementById('checkout-settled-copy');
  const confirmCheckoutBtn = document.getElementById('confirm-checkout-pay');

  let selectedPayMethod = 'Apple Pay';
  let currentCheckoutInvoice = state.activeInvoice;
  let checkoutTimer = null;

  const updateCheckoutPayBtn = () => {
    if (!confirmCheckoutBtn || !currentCheckoutInvoice) return;
    const currency = hasOwn(FX_RATES, currentCheckoutInvoice.currency) ? currentCheckoutInvoice.currency : 'USD';
    const fx = FX_RATES[currency];
    const localAmt = currentCheckoutInvoice.amountUSD / fx.rateToUSD;
    confirmCheckoutBtn.textContent = `Tap 2: Pay ${formatCurrency(localAmt, currency)} with ${selectedPayMethod}`;
    confirmCheckoutBtn.disabled = false;
  };

  const openCheckoutSimulator = (invoice) => {
    clearTimeout(checkoutTimer);
    currentCheckoutInvoice = sanitizeInvoice(invoice);
    const fx = FX_RATES[currentCheckoutInvoice.currency];
    const localAmt = currentCheckoutInvoice.amountUSD / fx.rateToUSD;

    if (checkoutInvoiceId) checkoutInvoiceId.textContent = `INVOICE #${currentCheckoutInvoice.id}`;
    if (checkoutModalTitle) checkoutModalTitle.textContent = currentCheckoutInvoice.studio;
    if (checkoutLinkDisplay) checkoutLinkDisplay.textContent = `${currentCheckoutInvoice.domain}/${currentCheckoutInvoice.slug}`;
    if (checkoutAmountDue) checkoutAmountDue.textContent = formatCurrency(localAmt, currentCheckoutInvoice.currency);
    if (checkoutFxLock) {
      checkoutFxLock.textContent = `FX Locked (${fx.label}): ${formatCurrency(currentCheckoutInvoice.amountUSD)} USD`;
    }
    if (checkoutPaymentStage) checkoutPaymentStage.hidden = false;
    if (checkoutSettledStage) checkoutSettledStage.hidden = true;
    updateCheckoutPayBtn();
    openModal(checkoutModal);
  };

  document.querySelectorAll('[data-pay-method]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPayMethod = btn.dataset.payMethod || 'Apple Pay';
      document.querySelectorAll('[data-pay-method]').forEach((b) => b.classList.toggle('is-active', b === btn));
      updateCheckoutPayBtn();
    });
  });

  if (confirmCheckoutBtn) {
    confirmCheckoutBtn.addEventListener('click', () => {
      clearTimeout(checkoutTimer);
      confirmCheckoutBtn.disabled = true;
      confirmCheckoutBtn.textContent = `Verifying ${selectedPayMethod} (3DS2 & FX Lock)...`;
      checkoutTimer = setTimeout(() => {
        if (checkoutPaymentStage) checkoutPaymentStage.hidden = true;
        if (checkoutSettledStage) checkoutSettledStage.hidden = false;
        const speedNote = selectedPayMethod === 'ACH / SEPA' ? 'within 1 business day' : 'in under 10 minutes (4m 12s)';
        if (checkoutSettledCopy) {
          checkoutSettledCopy.textContent = `Paid via ${selectedPayMethod}. Net funds (${formatCurrency(
            currentCheckoutInvoice.amountUSD * 0.985
          )}) settled ${speedNote} after flat 1.5% fee.`;
        }
      }, 900);
    });
  }

  const checkoutResetBtn = document.getElementById('checkout-reset-btn');
  if (checkoutResetBtn) {
    checkoutResetBtn.addEventListener('click', () => {
      clearTimeout(checkoutTimer);
      if (checkoutPaymentStage) checkoutPaymentStage.hidden = false;
      if (checkoutSettledStage) checkoutSettledStage.hidden = true;
      updateCheckoutPayBtn();
    });
  }

  document.getElementById('open-northbridge-checkout')?.addEventListener('click', () => {
    openCheckoutSimulator({
      id: 'PP-2048',
      studio: 'Northbridge Studio · London',
      client: 'Northbridge Client',
      slug: 'northbridge',
      domain: 'pay.pulsepay.io',
      amountUSD: 2400,
      currency: 'GBP',
      rail: 'Local Bank / USDC',
      dueDate: '2026-12-18',
      reminders: true
    });
  });

  document.getElementById('feature-preview-checkout')?.addEventListener('click', () => {
    openCheckoutSimulator(state.activeInvoice);
  });

  document.getElementById('launch-checkout-from-builder')?.addEventListener('click', () => {
    const previewInv = getCurrentBuilderInvoice();
    state.activeInvoice = previewInv;
    openCheckoutSimulator(previewInv);
  });

  document.getElementById('step-preview-checkout')?.addEventListener('click', () => {
    openCheckoutSimulator(state.activeInvoice);
  });

  document.getElementById('step-replay-settlement')?.addEventListener('click', () => {
    heroCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      heroIsVisible = true;
      playHeroSequence();
    }, 350);
  });

  /* ========================================================================
     9. Printable PDF Receipt & Real CSV Ledger Export + Legal Modals
     ======================================================================== */
  const infoModal = document.getElementById('info-modal');
  const infoModalEyebrow = document.getElementById('info-modal-eyebrow');
  const infoModalTitle = document.getElementById('info-modal-title');
  const infoModalBody = document.getElementById('info-modal-body');

  const openReceiptPreview = (rawInvoice) => {
    const invoice = sanitizeInvoice(rawInvoice);
    const fee = invoice.amountUSD * 0.015;
    const net = invoice.amountUSD - fee;

    if (infoModalEyebrow) infoModalEyebrow.textContent = `AUDIT-READY RECEIPT · #${invoice.id}`;
    if (infoModalTitle) infoModalTitle.textContent = 'Compliant PDF Invoice Preview';
    if (infoModalBody) {
      const paper = document.createElement('div');
      paper.className = 'receipt-paper';

      const head = document.createElement('div');
      head.className = 'receipt-head';

      const brandWrap = document.createElement('div');
      const brand = document.createElement('strong');
      brand.className = 'receipt-brand';
      brand.textContent = 'pulsepay';
      const sub = document.createElement('div');
      sub.className = 'receipt-sub';
      sub.textContent = `Receipt #${invoice.id} · ${invoice.domain}/${invoice.slug}`;
      brandWrap.append(brand, sub);

      const badge = document.createElement('span');
      badge.className = 'receipt-badge';
      badge.textContent = 'SETTLED';
      head.append(brandWrap, badge);

      const metaRow = document.createElement('div');
      metaRow.className = 'receipt-meta-row';
      [
        ['Recipient: ', invoice.studio],
        ['Client: ', invoice.client],
        ['Due Date: ', invoice.dueDate]
      ].forEach(([label, val]) => {
        const div = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = label;
        div.append(strong, document.createTextNode(val));
        metaRow.appendChild(div);
      });

      const table = document.createElement('table');
      table.className = 'receipt-table';
      const rows = [
        ['Gross Invoice Amount (USD)', formatCurrency(invoice.amountUSD), false],
        ['FX Conversion Markup', '$0.00 (0% Mid-Market)', false],
        ['PulsePay Flat Fee (1.5%)', `-${formatCurrency(fee)}`, false],
        [`Net Settlement (${invoice.rail})`, formatCurrency(net), true]
      ];
      rows.forEach(([label, val, isBold]) => {
        const tr = document.createElement('tr');
        const td1 = document.createElement('td');
        const td2 = document.createElement('td');
        if (isBold) {
          const s1 = document.createElement('strong');
          s1.textContent = label;
          const s2 = document.createElement('strong');
          s2.textContent = val;
          td1.appendChild(s1);
          td2.appendChild(s2);
        } else {
          td1.textContent = label;
          td2.textContent = val;
        }
        tr.append(td1, td2);
        table.appendChild(tr);
      });

      const actions = document.createElement('div');
      actions.className = 'receipt-print-actions';
      const printBtn = document.createElement('button');
      printBtn.type = 'button';
      printBtn.className = 'btn btn-primary';
      printBtn.id = 'print-receipt-btn';
      printBtn.textContent = 'Print / Save PDF';
      printBtn.addEventListener('click', () => window.print());
      actions.appendChild(printBtn);

      paper.append(head, metaRow, table, actions);
      infoModalBody.replaceChildren(paper);
    }
    openModal(infoModal);
  };

  const downloadCsvLedger = (rawInvoice) => {
    const invoice = sanitizeInvoice(rawInvoice);
    const fee = (invoice.amountUSD * 0.015).toFixed(2);
    const net = (invoice.amountUSD * 0.985).toFixed(2);
    const rows = [
      ['Invoice ID', 'Recipient', 'Client', 'Link', 'Client Currency', 'Gross USD', 'PulsePay Fee (1.5%)', 'Net Settlement USD', 'Payout Rail', 'Status'],
      [invoice.id, invoice.studio, invoice.client, `https://${invoice.domain}/${invoice.slug}`, invoice.currency, invoice.amountUSD.toFixed(2), fee, net, invoice.rail, 'Settled'],
      ['PP-2047', invoice.studio, 'Kestrel Labs Berlin', 'https://pay.pulsepay.io/kestrel', 'EUR', '1850.00', '27.75', '1822.25', 'Local Bank (SEPA)', 'Settled']
    ];
    const csv = rows.map((r) => r.map(sanitizeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulsepay-tax-ledger-${invoice.id.toLowerCase().replace(/[^a-z0-9-]/g, '')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Downloaded itemized CSV tax ledger');
  };

  document.getElementById('preview-sample-pdf')?.addEventListener('click', () => openReceiptPreview(state.activeInvoice));
  document.getElementById('builder-pdf-btn')?.addEventListener('click', () => openReceiptPreview(state.activeInvoice));
  document.getElementById('checkout-receipt-btn')?.addEventListener('click', () => openReceiptPreview(currentCheckoutInvoice));
  document.getElementById('download-sample-csv')?.addEventListener('click', () => downloadCsvLedger(state.activeInvoice));
  document.getElementById('builder-csv-btn')?.addEventListener('click', () => downloadCsvLedger(state.activeInvoice));

  document.querySelectorAll('[data-open-legal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.openLegal;
      if (!key || !hasOwn(LEGAL_CONTENT, key)) return;
      const entry = LEGAL_CONTENT[key];
      if (infoModalEyebrow) infoModalEyebrow.textContent = entry.eyebrow;
      if (infoModalTitle) infoModalTitle.textContent = entry.title;
      if (infoModalBody) infoModalBody.innerHTML = entry.html;
      openModal(infoModal);
    });
  });

  /* ========================================================================
     10. Deep-Link Handler (?pay=<slug>) for Copied Payment Links
     ======================================================================== */
  const urlParams = new URLSearchParams(window.location.search);
  const paySlug = urlParams.get('pay');
  if (paySlug) {
    const cleanSlug = sanitizeSlug(paySlug);
    const savedMatch = getSavedLinks().find((item) => item.slug === cleanSlug);
    const deepLinkedInvoice = sanitizeInvoice({
      id: urlParams.get('id') || savedMatch?.id || 'PP-2055',
      studio: urlParams.get('studio') || savedMatch?.studio || 'Northbridge Studio',
      client: urlParams.get('client') || savedMatch?.client || 'Client',
      slug: cleanSlug,
      domain: urlParams.get('domain') || savedMatch?.domain || 'pay.pulsepay.io',
      amountUSD: urlParams.get('amount') || savedMatch?.amountUSD || 2400,
      currency: urlParams.get('currency') || savedMatch?.currency || 'GBP',
      rail: urlParams.get('rail') || savedMatch?.rail || 'USDC Wallet (< 10 min)',
      dueDate: urlParams.get('due') || savedMatch?.dueDate || '2026-12-21',
      reminders: true
    });
    state.activeInvoice = deepLinkedInvoice;
    openCheckoutSimulator(deepLinkedInvoice);
  }
})();
