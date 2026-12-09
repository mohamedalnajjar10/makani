/* global figma */
/**
 * Makani 100% Complete — Local Figma Desktop Plugin
 *
 * Builds ALL remaining screens from makani_master_plan.md on Page 3 ("02 — Batch 2: Web, Admin & Mobile"):
 * - Section 08: Complete Admin & Moderation Console (all 6 screens from Section 16)
 * - Section 09: Complete Expo Mobile App (all 8 screens from Section 17, 390x844)
 * - Section 10: Remaining Web Routes, Legal/Static (Law 151/2020), English LTR & Mobile Web Parity
 *
 * Uses existing Makani Variables, Text Styles, Effect Styles, and Component Sets from Pages 00 & 01.
 */
(async function main() {
  try {
    await Promise.all([
      figma.loadFontAsync({ family: 'Cairo', style: 'Bold' }),
      figma.loadFontAsync({ family: 'Cairo', style: 'SemiBold' }),
      figma.loadFontAsync({ family: 'Cairo', style: 'Medium' }),
      figma.loadFontAsync({ family: 'Cairo', style: 'Regular' }),
      figma.loadFontAsync({ family: 'IBM Plex Sans', style: 'Bold' }),
      figma.loadFontAsync({ family: 'IBM Plex Sans', style: 'SemiBold' }),
      figma.loadFontAsync({ family: 'IBM Plex Sans', style: 'Medium' }),
      figma.loadFontAsync({ family: 'IBM Plex Sans', style: 'Regular' }),
      figma.loadFontAsync({ family: 'IBM Plex Mono', style: 'Medium' })
    ]);

    const p1 = figma.root.children[0];
    const p3 = figma.root.children[2] || figma.root.children[figma.root.children.length - 1];

    // Load local semantic Light variables & styles
    const cols = await figma.variables.getLocalVariableCollectionsAsync();
    const semLightCol = cols.find(c => c.name === '02 Semantic Color');
    const spaceCol = cols.find(c => c.name === '03 Spacing & Radii');
    const allVars = await figma.variables.getLocalVariablesAsync();
    const vars = {};
    for (const v of allVars) {
      if (v.variableCollectionId === semLightCol?.id || v.variableCollectionId === spaceCol?.id) {
        vars[v.name] = v;
      }
    }
    const ts = Object.fromEntries((await figma.getLocalTextStylesAsync()).map(s => [s.name, s]));
    const es = Object.fromEntries((await figma.getLocalEffectStylesAsync()).map(s => [s.name, s]));

    // Resolve reusable component sets from Page 00
    let [btnSet, badgeSet, propCardComp] = await Promise.all([
      figma.getNodeByIdAsync('7:229'),
      figma.getNodeByIdAsync('7:244'),
      figma.getNodeByIdAsync('7:308')
    ]);
    if (!btnSet || !badgeSet || !propCardComp) {
      await figma.setCurrentPageAsync(p1);
      btnSet = btnSet || p1.findOne(n => n.type === 'COMPONENT_SET' && n.name === 'Makani/Button');
      badgeSet = badgeSet || p1.findOne(n => n.type === 'COMPONENT_SET' && n.name === 'Makani/StatusBadge');
      propCardComp = propCardComp || p1.findOne(n => n.type === 'COMPONENT' && n.name === 'Makani/PropertyCard/Grid');
    }

    // Switch to Page 02
    await figma.setCurrentPageAsync(p3);

    // Idempotent cleanup of Sections 07B, 08, 09, 10, 11 (and any stray M01 from an interrupted run)
    for (const n of [...p3.children]) {
      if (
        n.name.startsWith('07B —') ||
        n.name.startsWith('08 —') ||
        n.name.startsWith('09 —') ||
        n.name.startsWith('10 —') ||
        n.name.startsWith('11 —') ||
        n.name.startsWith('M01 —')
      ) {
        n.remove();
      }
    }

    // Find bottom edge of existing Sections (06 & 07)
    let startY = 2800;
    for (const ch of p3.children) {
      startY = Math.max(startY, ch.y + ch.height + 100);
    }

    // Native Figma Plugin API auto-layout helper
    function al(dir = 'HORIZONTAL', props = {}) {
      const f = figma.createFrame();
      f.layoutMode = dir;
      f.primaryAxisSizingMode = 'AUTO';
      f.counterAxisSizingMode = 'AUTO';
      f.fills = [];
      for (const [k, v] of Object.entries(props)) {
        f[k] = v;
      }
      return f;
    }
    function bindFill(node, varName) {
      const v = vars[varName];
      if (!v) return;
      node.fills = [figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', v)];
    }
    function bindStroke(node, varName, weight = 1) {
      const v = vars[varName];
      if (!v) return;
      node.strokes = [figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', v)];
      node.strokeWeight = weight;
    }
    function hexPaint(hex, opacity = 1) {
      const c = hex.replace('#', '');
      return [{
        type: 'SOLID',
        color: { r: parseInt(c.slice(0, 2), 16) / 255, g: parseInt(c.slice(2, 4), 16) / 255, b: parseInt(c.slice(4, 6), 16) / 255 },
        opacity
      }];
    }
    async function makeText(str, styleName, opts = {}) {
      const t = figma.createText();
      if (ts[styleName]) await t.setTextStyleIdAsync(ts[styleName].id);
      t.characters = str;
      if (opts.fontSize) t.fontSize = opts.fontSize;
      t.textAlignHorizontal = opts.align || 'RIGHT';
      if (opts.width) {
        t.resize(opts.width, 40);
        t.textAutoResize = 'HEIGHT';
      } else {
        t.textAutoResize = 'WIDTH_AND_HEIGHT';
      }
      if (opts.varColor) bindFill(t, opts.varColor);
      else if (opts.hex) t.fills = hexPaint(opts.hex, opts.opacity ?? 1);
      return t;
    }
    function makeBtn(styleVal, sizeVal, labelText) {
      if (!btnSet) {
        const fb = al('HORIZONTAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 16, paddingRight: 16, cornerRadius: 8 });
        bindFill(fb, styleVal === 'Primary' ? 'color/brand/primary' : 'color/bg/surface');
        return fb;
      }
      const variant = btnSet.children.find(c => c.name.includes(`Style=${styleVal}`) && c.name.includes(`Size=${sizeVal}`)) || btnSet.defaultVariant;
      const inst = variant.createInstance();
      const lp = Object.keys(inst.componentProperties).find(k => k.startsWith('Label'));
      if (lp && labelText) inst.setProperties({ [lp]: labelText });
      return inst;
    }
    function makeBadge(statusVal, labelText) {
      if (!badgeSet) {
        const fb = al('HORIZONTAL', { paddingTop: 4, paddingBottom: 4, paddingLeft: 10, paddingRight: 10, cornerRadius: 9999 });
        bindFill(fb, 'color/bg/muted');
        return fb;
      }
      const variant = badgeSet.children.find(c => c.name.includes(`Status=${statusVal}`)) || badgeSet.defaultVariant;
      const inst = variant.createInstance();
      const lp = Object.keys(inst.componentProperties).find(k => k.startsWith('Label'));
      if (lp && labelText) inst.setProperties({ [lp]: labelText });
      return inst;
    }
    function makeCard(price, title) {
      if (!propCardComp) {
        const fb = al('VERTICAL', { paddingTop: 16, paddingBottom: 16, paddingLeft: 16, paddingRight: 16, cornerRadius: 12 });
        bindFill(fb, 'color/bg/surface'); bindStroke(fb, 'color/border/default', 1);
        return fb;
      }
      const inst = propCardComp.createInstance();
      const props = {};
      for (const k of Object.keys(inst.componentProperties)) {
        if (k.startsWith('Price') && price) props[k] = price;
        if (k.startsWith('Title') && title) props[k] = title;
      }
      if (Object.keys(props).length) inst.setProperties(props);
      return inst;
    }
    async function makeInput(label, val, width = 380) {
      const wrap = al('VERTICAL', { itemSpacing: 6, counterAxisAlignItems: 'MAX' });
      wrap.resize(width, 72);
      wrap.layoutSizingHorizontal = 'FIXED';
      wrap.layoutSizingVertical = 'HUG';
      wrap.appendChild(await makeText(label, 'AR / UI Label', { varColor: 'color/text/primary' }));
      const box = al('HORIZONTAL', { paddingLeft: 14, paddingRight: 14, paddingTop: 10, paddingBottom: 10, cornerRadius: 8, primaryAxisAlignItems: 'MAX', counterAxisAlignItems: 'CENTER' });
      box.resize(width, 44);
      box.layoutSizingHorizontal = 'FIXED';
      box.layoutSizingVertical = 'FIXED';
      bindFill(box, 'color/bg/surface');
      bindStroke(box, 'color/border/input', 1);
      box.appendChild(await makeText(val, 'AR / Body Default', { varColor: 'color/text/primary' }));
      wrap.appendChild(box);
      return wrap;
    }
    async function makePublicHeader(active = 'home') {
      const hdr = al('HORIZONTAL', {
        paddingTop: 14, paddingBottom: 14, paddingLeft: 64, paddingRight: 64,
        primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER'
      });
      hdr.resize(1440, 72);
      hdr.layoutSizingHorizontal = 'FIXED';
      hdr.layoutSizingVertical = 'FIXED';
      bindFill(hdr, 'color/bg/surface');
      bindStroke(hdr, 'color/border/default', 1);
      const left = al('HORIZONTAL', { itemSpacing: 12, counterAxisAlignItems: 'CENTER' });
      left.appendChild(makeBtn('Primary', 'md', '+ أضف عقارك'));
      left.appendChild(makeBtn('Outline', 'md', 'حسابي'));
      hdr.appendChild(left);
      const nav = al('HORIZONTAL', { itemSpacing: 24, counterAxisAlignItems: 'CENTER' });
      for (const [k, l] of [['how', 'كيف يعمل'], ['packages', 'الباقات'], ['compounds', 'الكمبوندات'], ['map', 'الخريطة'], ['rent', 'للإيجار'], ['sale', 'للبيع']]) {
        nav.appendChild(await makeText(l, k === active ? 'AR / UI Label Bold' : 'AR / UI Label', { varColor: k === active ? 'color/brand/primary' : 'color/text/secondary' }));
      }
      hdr.appendChild(nav);
      hdr.appendChild(await makeText('مكاني', 'AR / Heading H2', { varColor: 'color/text/primary' }));
      return hdr;
    }
    async function makeAdminSidebar(activeKey = 'mod') {
      const sb = al('VERTICAL', { paddingTop: 28, paddingBottom: 28, paddingLeft: 18, paddingRight: 18, itemSpacing: 8, counterAxisAlignItems: 'MAX' });
      sb.resize(252, 920);
      sb.fills = hexPaint('#193831');
      const hdr = al('VERTICAL', { itemSpacing: 4, paddingBottom: 16, counterAxisAlignItems: 'MAX' });
      hdr.appendChild(await makeText('إدارة مكاني', 'AR / Heading H2', { hex: '#FFFFFF' }));
      hdr.appendChild(await makeText('Cloudflare Access + 2FA TOTP', 'Mono / Ref Code', { align: 'RIGHT', hex: '#99F6E4' }));
      sb.appendChild(hdr);
      for (const [k, lbl] of [
        ['kpi', 'لوحة المؤشرات (KPIs)'],
        ['mod', 'طابور المراجعة (14)'],
        ['rep', 'البلاغات والصور (3)'],
        ['usr', 'المستخدمون والتوثيق'],
        ['loc', 'المواقع والفئات (27/445)'],
        ['pkg', 'الباقات وطلبات الاشتراك (6)'],
        ['cmp', 'استشارات المشاريع (19)'],
        ['spn', 'مساحات الرعاية والمرادفات'],
        ['aud', 'سجل التدقيق والأدوات']
      ]) {
        const item = al('HORIZONTAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 14, paddingRight: 14, cornerRadius: 8, primaryAxisAlignItems: 'MAX' });
        sb.appendChild(item);
        item.layoutSizingHorizontal = 'FILL';
        if (k === activeKey) item.fills = hexPaint('#115E59');
        item.appendChild(await makeText(lbl, k === activeKey ? 'AR / UI Label Bold' : 'AR / UI Label', { hex: k === activeKey ? '#FFFFFF' : '#CCFBF1' }));
      }
      return sb;
    }
    async function makeAdminShell(name, activeKey) {
      const scr = al('HORIZONTAL', { name });
      scr.resize(1440, 920);
      scr.layoutSizingHorizontal = 'FIXED';
      scr.layoutSizingVertical = 'FIXED';
      bindFill(scr, 'color/bg/canvas');
      const mainCol = al('VERTICAL', { paddingTop: 24, paddingBottom: 24, paddingLeft: 28, paddingRight: 28, itemSpacing: 18, counterAxisAlignItems: 'MAX' });
      scr.appendChild(mainCol);
      mainCol.layoutSizingHorizontal = 'FILL';
      mainCol.layoutSizingVertical = 'FILL';
      const sb = await makeAdminSidebar(activeKey);
      scr.appendChild(sb);
      sb.layoutSizingHorizontal = 'FIXED';
      sb.layoutSizingVertical = 'FILL';
      return { scr, mainCol };
    }

    // =========================================================================
    // SECTION 08: ADMIN & MODERATION CONSOLE (ALL 6 SCREENS — SECTION 16)
    // =========================================================================
    const secAdm = figma.createSection();
    secAdm.name = '08 — Admin & Moderation Console (Complete Section 16)';
    secAdm.x = 0;
    secAdm.y = startY;

    // --- 5.1 MODERATION SPLIT-VIEW WORKSPACE ---
    const { scr: scrMod, mainCol: modMain } = await makeAdminShell('5.1 — Moderation Split-View Console (1440x920)', 'mod');
    secAdm.appendChild(scrMod); scrMod.x = 60; scrMod.y = 80;

    const leaseBar = al('HORIZONTAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 18, paddingRight: 18, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 12 });
    bindFill(leaseBar, 'color/bg/surface'); bindStroke(leaseBar, 'color/border/default', 1);
    modMain.appendChild(leaseBar); leaseBar.layoutSizingHorizontal = 'FILL';
    const leaseLeft = al('HORIZONTAL', { itemSpacing: 10, counterAxisAlignItems: 'CENTER' });
    leaseLeft.appendChild(makeBadge('Pending', 'قفل المراجعة: 09:38 متبقية (Lease 10m)'));
    leaseLeft.appendChild(makeBadge('Changes', 'اشتباه تكرار pHash 94%'));
    leaseBar.appendChild(leaseLeft);
    leaseBar.appendChild(await makeText('مراجعة إعلان EG-10519 — عنصر 1 من 14 (FIFO Priority)', 'AR / Heading H3', { varColor: 'color/text/primary' }));

    const split = al('HORIZONTAL', { itemSpacing: 20 });
    modMain.appendChild(split); split.layoutSizingHorizontal = 'FILL'; split.layoutSizingVertical = 'FILL';

    const mediaCol = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 20, paddingRight: 20, itemSpacing: 14, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(mediaCol, 'color/bg/surface'); bindStroke(mediaCol, 'color/border/default', 1);
    split.appendChild(mediaCol); mediaCol.layoutSizingHorizontal = 'FILL'; mediaCol.layoutSizingVertical = 'FILL';
    mediaCol.appendChild(await makeText('الصور المرفوعة (روابط مؤقتة من processed-private)', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));

    const phAlert = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 14, cornerRadius: 10, counterAxisAlignItems: 'MAX' });
    bindFill(phAlert, 'color/status/rejected-bg'); bindStroke(phAlert, 'color/status/rejected-border', 1);
    mediaCol.appendChild(phAlert); phAlert.layoutSizingHorizontal = 'FILL';
    phAlert.appendChild(await makeText('تنبيه pHash: الصورة #2 تتطابق بنسبة 94% مع الإعلان المؤرشف EG-09821', 'AR / Badge', { varColor: 'color/status/rejected-fg' }));

    const mGrid = al('HORIZONTAL', { itemSpacing: 12 });
    mGrid.layoutWrap = 'WRAP'; mGrid.counterAxisSpacing = 12;
    mediaCol.appendChild(mGrid); mGrid.layoutSizingHorizontal = 'FILL';
    for (const lbl of ['صورة #1 (الغلاف • 1600w)', 'صورة #2 (تطابق pHash 94%)', 'صورة #3 (نظيفة • EXIF محذوف)', 'صورة #4 (نظيفة • EXIF محذوف)']) {
      const tile = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 12, paddingRight: 12, primaryAxisAlignItems: 'MAX', counterAxisAlignItems: 'MAX', cornerRadius: 10 });
      tile.resize(245, 125); tile.layoutSizingHorizontal = 'FIXED'; tile.layoutSizingVertical = 'FIXED';
      tile.fills = lbl.includes('pHash') ? hexPaint('#FEE2E2') : hexPaint('#DCEBE8');
      if (lbl.includes('pHash')) bindStroke(tile, 'color/status/rejected-border', 1.5);
      tile.appendChild(await makeText(lbl, 'AR / Badge', { varColor: lbl.includes('pHash') ? 'color/status/rejected-fg' : 'color/text/primary' }));
      mGrid.appendChild(tile);
    }

    const reasonBox = al('HORIZONTAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 14, paddingRight: 14, cornerRadius: 8, primaryAxisAlignItems: 'MAX' });
    bindFill(reasonBox, 'color/bg/canvas'); bindStroke(reasonBox, 'color/border/input', 1);
    mediaCol.appendChild(reasonBox); reasonBox.layoutSizingHorizontal = 'FILL';
    reasonBox.appendChild(await makeText('سبب التعديل القابل للتحرير: يرجى استبدال الصورة #2 بصورة حديثة بدون علامات مائية.', 'AR / Body Default', { varColor: 'color/text/primary' }));

    const dataCol = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 20, paddingRight: 20, itemSpacing: 12, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(dataCol, 'color/bg/surface'); bindStroke(dataCol, 'color/border/default', 1);
    split.appendChild(dataCol); dataCol.layoutSizingHorizontal = 'FILL'; dataCol.layoutSizingVertical = 'FILL';
    dataCol.appendChild(await makeText('بيانات النسخة المرسلة وتاريخ المعلن', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
    for (const [k, v] of [
      ['العنوان', 'شقة 175 م² تشطيب ألترا سوبر لوكس — اللوتس الجنوبية'],
      ['الموقع ودقة الدبوس', 'القاهرة ← القاهرة الجديدة ← اللوتس (تقريبي ~300م)'],
      ['السعر والمساحة', '4,400,000 ج.م (25,142 ج/م²) • تقسيط 5 سنوات'],
      ['المعلن', 'كريم صلاح (سمسار • +20 112 334 5566) • 2 إعلانات سابقة • 0 بلاغات']
    ]) {
      const row = al('VERTICAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 14, paddingRight: 14, itemSpacing: 2, cornerRadius: 8, counterAxisAlignItems: 'MAX' });
      bindFill(row, 'color/bg/canvas');
      dataCol.appendChild(row); row.layoutSizingHorizontal = 'FILL';
      row.appendChild(await makeText(k, 'AR / Caption', { varColor: 'color/text/secondary' }));
      row.appendChild(await makeText(v, 'AR / UI Label Bold', { width: 490, varColor: 'color/text/primary' }));
    }

    const actBar = al('HORIZONTAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 20, paddingRight: 20, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 12 });
    bindFill(actBar, 'color/bg/surface'); bindStroke(actBar, 'color/border/default', 1);
    modMain.appendChild(actBar); actBar.layoutSizingHorizontal = 'FILL';
    const actBtns = al('HORIZONTAL', { itemSpacing: 12 });
    actBtns.appendChild(makeBtn('Destructive', 'lg', '[R] رفض الإعلان'));
    actBtns.appendChild(makeBtn('Secondary', 'lg', '[C] طلب تعديل'));
    actBtns.appendChild(makeBtn('Primary', 'lg', '[A] موافقة ونشر في public-media'));
    actBar.appendChild(actBtns);
    actBar.appendChild(await makeText('اختصارات لوحة المفاتيح: A / C / R', 'Mono / Ref Code', { align: 'LEFT', varColor: 'color/text/secondary' }));

    // --- 5.2 ADMIN KPIs, PLAN ACTIVATION & COMPOUND LEADS ---
    const { scr: scrBiz, mainCol: bizMain } = await makeAdminShell('5.2 — Admin KPIs, Plan Activation & Compound Leads CRM (1440x920)', 'pkg');
    secAdm.appendChild(scrBiz); scrBiz.x = 1560; scrBiz.y = 80;

    const aKpi = al('HORIZONTAL', { itemSpacing: 16 });
    bizMain.appendChild(aKpi); aKpi.layoutSizingHorizontal = 'FILL';
    for (const [val, lbl] of [['19', 'استشارات كمبوندات جديدة'], ['6', 'طلبات باقات معلقة'], ['18 دقيقة', 'زمن المراجعة الوسيط'], ['1,240', 'إعلاناً منشوراً نشطاً']]) {
      const c = al('VERTICAL', { paddingTop: 16, paddingBottom: 16, paddingLeft: 20, paddingRight: 20, itemSpacing: 4, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
      bindFill(c, 'color/bg/surface'); bindStroke(c, 'color/border/default', 1);
      aKpi.appendChild(c); c.layoutSizingHorizontal = 'FILL';
      c.appendChild(await makeText(lbl, 'AR / Caption', { varColor: 'color/text/secondary' }));
      c.appendChild(await makeText(val, 'AR / Price Card', { varColor: 'color/brand/primary' }));
    }

    const prCard = al('VERTICAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 22, paddingRight: 22, itemSpacing: 12, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(prCard, 'color/bg/surface'); bindStroke(prCard, 'color/border/default', 1);
    bizMain.appendChild(prCard); prCard.layoutSizingHorizontal = 'FILL';
    prCard.appendChild(await makeText('طابور طلبات الباقات (plan_requests) — تفعيل الحصص بدون دفع عبر الموقع', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [agency, plan, phone, st] of [
      ['شركة النخبة العقارية (أحمد منصور)', 'باقة السمسار الأساسية (20 إعلان + 5 أيام تمييز)', '+20 100 456 7890', 'Pending'],
      ['أفق للتطوير والتسويق', 'تمييز إعلان EG-10498 لمدة 30 يوماً', '+20 122 889 1020', 'Published']
    ]) {
      const row = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 10 });
      bindFill(row, 'color/bg/canvas');
      prCard.appendChild(row); row.layoutSizingHorizontal = 'FILL';
      row.appendChild(st === 'Pending' ? makeBtn('Primary', 'md', 'تفعيل ومنح الرصيد (GRANT)') : makeBadge('Published', 'مفعّلة بالـ Ledger'));
      row.appendChild(await makeText(phone, 'Mono / Ref Code', { align: 'LEFT', varColor: 'color/text/secondary' }));
      const info = al('VERTICAL', { itemSpacing: 2, counterAxisAlignItems: 'MAX' });
      info.appendChild(await makeText(agency, 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
      info.appendChild(await makeText(plan, 'AR / Caption', { varColor: 'color/text/secondary' }));
      row.appendChild(info);
    }

    const clCard = al('VERTICAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 22, paddingRight: 22, itemSpacing: 12, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(clCard, 'color/bg/surface'); bindStroke(clCard, 'color/border/default', 1);
    bizMain.appendChild(clCard); clCard.layoutSizingHorizontal = 'FILL';
    clCard.appendChild(await makeText('طابور استشارات المشاريع الجديدة (compound_leads — عمولة 2%–4%)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [client, cmp, budget, status] of [
      ['سارة عبد الرحمن • +20 109 876 5432', 'ميفيدا — التجمع الخامس (شقة 3 غرف)', '5–8 مليون ج.م', 'NEW • جديد'],
      ['خالد محمود • +20 101 223 4455', 'بادية — 6 أكتوبر (تاون هاوس)', '10–14 مليون ج.م', 'ASSIGNED_TO_PARTNER']
    ]) {
      const row = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 10 });
      bindFill(row, 'color/bg/canvas');
      clCard.appendChild(row); row.layoutSizingHorizontal = 'FILL';
      row.appendChild(makeBtn('Outline', 'md', 'إسناد لمستشار مكاني'));
      row.appendChild(makeBadge(status.startsWith('NEW') ? 'Changes' : 'Published', status));
      row.appendChild(await makeText(budget, 'AR / UI Label Bold', { varColor: 'color/brand/primary' }));
      const info = al('VERTICAL', { itemSpacing: 2, counterAxisAlignItems: 'MAX' });
      info.appendChild(await makeText(client, 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
      info.appendChild(await makeText(cmp, 'AR / Caption', { varColor: 'color/text/secondary' }));
      row.appendChild(info);
    }

    // --- 5.3 REPORTS, PRIVACY PHOTO REVOKE & USERS MANAGEMENT ---
    const { scr: scrRep, mainCol: repMain } = await makeAdminShell('5.3 — Admin Reports, Photo Privacy Revoke & Users (1440x920)', 'rep');
    secAdm.appendChild(scrRep); scrRep.x = 3060; scrRep.y = 80;

    repMain.appendChild(await makeText('البلاغات وسحب الصور الفوري (CDN Purge ≤60s) + إدارة المستخدمين', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    const repCard = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 22, paddingRight: 22, itemSpacing: 12, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(repCard, 'color/bg/surface'); bindStroke(repCard, 'color/border/default', 1);
    repMain.appendChild(repCard); repCard.layoutSizingHorizontal = 'FILL';
    repCard.appendChild(await makeText('بلاغات العقارات والخصوصية المجمّعة', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [rRef, rType, rDesc] of [
      ['EG-10412 • صورة #4', 'بلاغ خصوصية صورة (PRIVACY)', 'الصورة تُظهر واجهة منزل الجار ولوحة سيارة — يتطلب حذف وسحب فوري من public-media وCDN.'],
      ['EG-10398 • 4 بلاغات', 'عقار غير متاح / سعر مضلل', 'أبلغ 4 باحثين عن بيع الوحدة — تجميد مؤقت وتحذير المعلن.']
    ]) {
      const row = al('HORIZONTAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 10 });
      bindFill(row, 'color/status/rejected-bg'); bindStroke(row, 'color/status/rejected-border', 1);
      repCard.appendChild(row); row.layoutSizingHorizontal = 'FILL';
      row.appendChild(makeBtn('Destructive', 'md', rType.includes('PRIVACY') ? 'سحب الصورة + Purge CDN' : 'إيقاف الإعلان'));
      const inf = al('VERTICAL', { itemSpacing: 2, counterAxisAlignItems: 'MAX' });
      inf.appendChild(await makeText(`${rRef} — ${rType}`, 'AR / UI Label Bold', { varColor: 'color/status/rejected-fg' }));
      inf.appendChild(await makeText(rDesc, 'AR / Caption', { width: 720, varColor: 'color/text/primary' }));
      row.appendChild(inf);
    }

    const usrCard = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 22, paddingRight: 22, itemSpacing: 12, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(usrCard, 'color/bg/surface'); bindStroke(usrCard, 'color/border/default', 1);
    repMain.appendChild(usrCard); usrCard.layoutSizingHorizontal = 'FILL';
    usrCard.appendChild(await makeText('إدارة المستخدمين والتوثيق والجلسات (Users & Trusted Publisher)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [uName, uMeta, uRole] of [
      ['أحمد منصور • ahmed@elite-eg.com • +20 100 456 7890', 'نشط • 2 جلسات • سمسار موثّق ✓ • Trusted Publisher', 'LISTER (BROKER)'],
      ['محمد سمير • m.samir@mail.com • +20 114 900 1122', 'تحذير 1 • اشتباه سحب أرقام (95 كشفاً)', 'SEEKER']
    ]) {
      const row = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 10 });
      bindFill(row, 'color/bg/canvas');
      usrCard.appendChild(row); row.layoutSizingHorizontal = 'FILL';
      const uBtns = al('HORIZONTAL', { itemSpacing: 8 });
      uBtns.appendChild(makeBtn('Outline', 'md', 'عرض الجلسات'));
      uBtns.appendChild(makeBtn(uRole.startsWith('SEEKER') ? 'Destructive' : 'Secondary', 'md', uRole.startsWith('SEEKER') ? 'حظر وإبطال Token' : 'ناشر موثوق'));
      row.appendChild(uBtns);
      row.appendChild(makeBadge(uRole.startsWith('LISTER') ? 'Published' : 'Changes', uRole));
      const ui = al('VERTICAL', { itemSpacing: 2, counterAxisAlignItems: 'MAX' });
      ui.appendChild(await makeText(uName, 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
      ui.appendChild(await makeText(uMeta, 'AR / Caption', { varColor: 'color/text/secondary' }));
      row.appendChild(ui);
    }

    // --- 5.4 LOCATIONS TREE, CATEGORIES & AMENITIES ---
    const { scr: scrLoc, mainCol: locMain } = await makeAdminShell('5.4 — Admin Egypt Locations Tree, Map Pin & Categories (1440x920)', 'loc');
    secAdm.appendChild(scrLoc); scrLoc.x = 60; scrLoc.y = 1080;

    locMain.appendChild(await makeText('إدارة شجرة مواقع مصر (27 محافظة • 332 مدينة • 445 حي/كمبوند) والفئات', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    const locSplit = al('HORIZONTAL', { itemSpacing: 20 });
    locMain.appendChild(locSplit); locSplit.layoutSizingHorizontal = 'FILL'; locSplit.layoutSizingVertical = 'FILL';

    const locForm = al('VERTICAL', { paddingTop: 22, paddingBottom: 22, paddingLeft: 22, paddingRight: 22, itemSpacing: 14, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(locForm, 'color/bg/surface'); bindStroke(locForm, 'color/border/default', 1);
    locSplit.appendChild(locForm); locForm.layoutSizingHorizontal = 'FILL'; locForm.layoutSizingVertical = 'FILL';
    locForm.appendChild(await makeText('تحرير الكيان: التجمع الخامس (District #140)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    locForm.appendChild(await makeInput('الاسم بالعربية والإنجليزية', 'التجمع الخامس  |  Fifth Settlement', 500));
    locForm.appendChild(await makeInput('الأسماء البديلة (location_aliases)', '5th Settlement, التجمع, Fifth Settlement', 500));
    const pinPreview = al('HORIZONTAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 18, paddingRight: 18, primaryAxisAlignItems: 'CENTER', cornerRadius: 12 });
    pinPreview.resize(500, 140); locForm.appendChild(pinPreview); pinPreview.layoutSizingHorizontal = 'FILL'; pinPreview.layoutSizingVertical = 'FIXED';
    pinPreview.fills = hexPaint('#DCEBE8'); bindStroke(pinPreview, 'color/brand/primary', 1.5);
    pinPreview.appendChild(await makeText('PostGIS Point: 30.0074° N, 31.4913° E • GIST Indexed', 'Mono / Ref Code', { align: 'CENTER', varColor: 'color/brand/primary' }));
    const locBtns = al('HORIZONTAL', { itemSpacing: 12 });
    locBtns.appendChild(makeBtn('Outline', 'md', 'دمج مكرر (Merge)'));
    locBtns.appendChild(makeBtn('Primary', 'md', 'حفظ وتحديث الكاش (PUT)'));
    locForm.appendChild(locBtns);

    const treeCol = al('VERTICAL', { paddingTop: 22, paddingBottom: 22, paddingLeft: 22, paddingRight: 22, itemSpacing: 10, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(treeCol, 'color/bg/surface'); bindStroke(treeCol, 'color/border/default', 1);
    locSplit.appendChild(treeCol); treeCol.layoutSizingHorizontal = 'FILL'; treeCol.layoutSizingVertical = 'FILL';
    treeCol.appendChild(await makeText('شجرة المواقع والفئات النشطة', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [lvl, act] of [
      ['▼ محافظة القاهرة (28 مدينة/قسم)', false],
      ['  ▼ القاهرة الجديدة (42 حي وكمبوند)', false],
      ['    • التجمع الخامس (District #140 — نشط)', true],
      ['    • كمبوند ميفيدا (Compound #312 — نشط)', false],
      ['    • مدينة الرحاب (District #144 — نشط)', false],
      ['▼ محافظة الجيزة (الشيخ زايد • 6 أكتوبر)', false],
      ['▼ الفئات العقارية: 11 فئة مفعّلة • 9 مرافق قياسية', false]
    ]) {
      const tr = al('HORIZONTAL', { paddingTop: 9, paddingBottom: 9, paddingLeft: 14, paddingRight: 14, cornerRadius: 8, primaryAxisAlignItems: 'MAX' });
      bindFill(tr, act ? 'color/bg/brand-subtle' : 'color/bg/canvas');
      if (act) bindStroke(tr, 'color/brand/primary', 1.5);
      treeCol.appendChild(tr); tr.layoutSizingHorizontal = 'FILL';
      tr.appendChild(await makeText(lvl, act ? 'AR / UI Label Bold' : 'AR / Body Default', { varColor: act ? 'color/brand/primary' : 'color/text/primary' }));
    }

    // --- 5.5 SPONSORED SLOTS SCHEDULER & SEARCH SYNONYMS ---
    const { scr: scrSpn, mainCol: spnMain } = await makeAdminShell('5.5 — Admin Sponsored Slots Scheduler & Search Synonyms (1440x920)', 'spn');
    secAdm.appendChild(scrSpn); scrSpn.x = 1560; scrSpn.y = 1080;

    spnMain.appendChild(await makeText('جدولة مساحات الرعاية (Sponsored Slots) ومرادفات Meilisearch', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    const spnCard = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 22, paddingRight: 22, itemSpacing: 12, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(spnCard, 'color/bg/surface'); bindStroke(spnCard, 'color/border/default', 1);
    spnMain.appendChild(spnCard); spnCard.layoutSizingHorizontal = 'FILL';
    const spnHdr = al('HORIZONTAL', { primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    spnCard.appendChild(spnHdr); spnHdr.layoutSizingHorizontal = 'FILL';
    spnHdr.appendChild(makeBtn('Primary', 'md', '+ جدولة مساحة رعاية'));
    spnHdr.appendChild(await makeText('الحملات الموجهة جغرافياً (Valkey Impression & Click Tracking)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [slotName, scope, stats, act] of [
      ['HOME_BANNER • ميفيدا جاردنز (إعمار)', 'القاهرة الجديدة • 01–31 ديسمبر 2026', '42,100 ظهور • 1,380 نقرة (3.27%)', true],
      ['CATEGORY_SPONSOR • راعي شاليهات الساحل', 'الساحل الشمالي • فئة شاليهات', '18,450 ظهور • 610 نقرات (3.30%)', true]
    ]) {
      const r = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 10 });
      bindFill(r, 'color/bg/canvas');
      spnCard.appendChild(r); r.layoutSizingHorizontal = 'FILL';
      r.appendChild(makeBadge(act ? 'Published' : 'Sold', act ? 'نشط الآن' : 'مجدول'));
      r.appendChild(await makeText(stats, 'AR / UI Label Bold', { varColor: 'color/brand/primary' }));
      const inf = al('VERTICAL', { itemSpacing: 2, counterAxisAlignItems: 'MAX' });
      inf.appendChild(await makeText(slotName, 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
      inf.appendChild(await makeText(scope, 'AR / Caption', { varColor: 'color/text/secondary' }));
      r.appendChild(inf);
    }

    const synCard = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 22, paddingRight: 22, itemSpacing: 12, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(synCard, 'color/bg/surface'); bindStroke(synCard, 'color/border/default', 1);
    spnMain.appendChild(synCard); synCard.layoutSizingHorizontal = 'FILL';
    const synHdr = al('HORIZONTAL', { primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    synCard.appendChild(synHdr); synHdr.layoutSizingHorizontal = 'FILL';
    synHdr.appendChild(makeBtn('Secondary', 'md', 'تطبيق على Meilisearch فوراً'));
    synHdr.appendChild(await makeText('مرادفات البحث العامة (search_synonyms — غير الجغرافية)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const syn of [
      'شقة  ↔  apartment  ↔  flat  ↔  شقق',
      'دوبلكس  ↔  duplex  ↔  بنتهاوس  ↔  penthouse',
      'سوبر لوكس  ↔  super lux  ↔  تشطيب كامل'
    ]) {
      const sr = al('HORIZONTAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'MAX', cornerRadius: 8 });
      bindFill(sr, 'color/bg/canvas');
      synCard.appendChild(sr); sr.layoutSizingHorizontal = 'FILL';
      sr.appendChild(await makeText(syn, 'AR / Body Default', { varColor: 'color/text/primary' }));
    }

    // --- 5.6 AUDIT LOGS DIFF VIEWER & OPS TOOLS ---
    const { scr: scrAud, mainCol: audMain } = await makeAdminShell('5.6 — Admin Audit Logs Diff Viewer & Ops Tools (1440x920)', 'aud');
    secAdm.appendChild(scrAud); scrAud.x = 3060; scrAud.y = 1080;

    audMain.appendChild(await makeText('سجل التدقيق (Before/After Diff) وأدوات التشغيل (Ops & Queues)', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    const audCard = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 22, paddingRight: 22, itemSpacing: 12, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(audCard, 'color/bg/surface'); bindStroke(audCard, 'color/border/default', 1);
    audMain.appendChild(audCard); audCard.layoutSizingHorizontal = 'FILL';
    audCard.appendChild(await makeText('آخر عمليات التدقيق الحساسة (audit_logs)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [actor, action, diff] of [
      ['Admin (م. طارق)', 'ENTITLEMENT.GRANT → أحمد منصور', 'before: {slots: 3}  →  after: {slots: 20, featureDays: 5}'],
      ['Moderator (س. علي)', 'MEDIA.REVOKE → EG-10412#4', 'before: {visibility: PUBLIC}  →  after: {visibility: REVOKED, cdnPurged: true}']
    ]) {
      const r = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, itemSpacing: 4, cornerRadius: 10, counterAxisAlignItems: 'MAX' });
      bindFill(r, 'color/bg/canvas');
      audCard.appendChild(r); r.layoutSizingHorizontal = 'FILL';
      r.appendChild(await makeText(`${actor}  •  ${action}`, 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
      r.appendChild(await makeText(diff, 'Mono / Ref Code', { align: 'LEFT', varColor: 'color/brand/primary' }));
    }

    const opsCard = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 22, paddingRight: 22, itemSpacing: 14, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(opsCard, 'color/bg/surface'); bindStroke(opsCard, 'color/border/default', 1);
    audMain.appendChild(opsCard); opsCard.layoutSizingHorizontal = 'FILL';
    opsCard.appendChild(await makeText('أدوات التشغيل (Meilisearch Zero-Downtime Reindex • Valkey • BullMQ)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    const opsRow = al('HORIZONTAL', { itemSpacing: 12 });
    opsCard.appendChild(opsRow);
    opsRow.appendChild(makeBtn('Primary', 'lg', 'إعادة فهرسة Meilisearch (swapIndexes)'));
    opsRow.appendChild(makeBtn('Secondary', 'lg', 'تنظيف كاش Valkey'));
    opsRow.appendChild(makeBtn('Outline', 'lg', 'فتح Bull Board المحمي'));

    secAdm.resizeWithoutConstraints(4580, 2080);

    // =========================================================================
    // SECTION 09: EXPO MOBILE APP (12 COMPLETE WEB-GRADE SCREENS — 390px)
    // =========================================================================
    const secMob = figma.createSection();
    secMob.name = '09 — Expo Mobile App (12 Full Web-Grade Screens • 390px)';
    secMob.x = 0;
    secMob.y = secAdm.y + secAdm.height + 100;

    async function makeMobileShell(name, fixedHeight = null) {
      const phone = al('VERTICAL', { name });
      phone.resize(390, fixedHeight || 900);
      phone.layoutSizingHorizontal = 'FIXED';
      phone.layoutSizingVertical = fixedHeight ? 'FIXED' : 'HUG';
      phone.cornerRadius = 36;
      phone.clipsContent = true;
      bindFill(phone, 'color/bg/canvas');
      bindStroke(phone, 'color/text/primary', 4);
      if (es['Elevation / Floating']) await phone.setEffectStyleIdAsync(es['Elevation / Floating'].id);
      const sb = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 8, paddingLeft: 24, paddingRight: 24, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
      phone.appendChild(sb); sb.layoutSizingHorizontal = 'FILL';
      bindFill(sb, 'color/bg/surface');
      sb.appendChild(await makeText('02:30', 'Mono / Ref Code', { align: 'LEFT', varColor: 'color/text/primary' }));
      sb.appendChild(await makeText('5G • 100%', 'Mono / Ref Code', { align: 'RIGHT', varColor: 'color/text/primary' }));
      return phone;
    }
    async function makeMobileTabs(activeTab = 'home') {
      const bar = al('HORIZONTAL', { paddingTop: 10, paddingBottom: 18, paddingLeft: 10, paddingRight: 10, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
      bindFill(bar, 'color/bg/surface'); bindStroke(bar, 'color/border/default', 1);
      for (const [k, lbl] of [['account', 'حسابي'], ['fav', 'المفضلة'], ['map', 'الخريطة'], ['search', 'البحث'], ['home', 'الرئيسية']]) {
        const isAct = k === activeTab;
        const tab = al('VERTICAL', { itemSpacing: 2, primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER' });
        tab.appendChild(await makeText(isAct ? '●' : '○', 'AR / Caption', { align: 'CENTER', varColor: isAct ? 'color/brand/primary' : 'color/text/muted' }));
        tab.appendChild(await makeText(lbl, isAct ? 'AR / UI Label Bold' : 'AR / Caption', { align: 'CENTER', varColor: isAct ? 'color/brand/primary' : 'color/text/secondary' }));
        bar.appendChild(tab); tab.layoutSizingHorizontal = 'FILL';
      }
      return bar;
    }
    async function makeMobilePropertyCard(price, title, loc, specs, badgeKind = 'Featured', badgeTxt = 'إعلان مميز • للبيع', equivNote = null) {
      const card = al('VERTICAL', { cornerRadius: 16, counterAxisAlignItems: 'MAX' });
      card.clipsContent = true; bindFill(card, 'color/bg/surface'); bindStroke(card, 'color/border/default', 1);
      if (es['Elevation / Card']) await card.setEffectStyleIdAsync(es['Elevation / Card'].id);
      const img = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 12, paddingRight: 12, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'MAX' });
      img.resize(358, 172); card.appendChild(img); img.layoutSizingHorizontal = 'FILL'; img.layoutSizingVertical = 'FIXED';
      img.fills = hexPaint('#C8DFDA');
      const topR = al('HORIZONTAL', { primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
      img.appendChild(topR); topR.layoutSizingHorizontal = 'FILL';
      const favPill = al('HORIZONTAL', { paddingTop: 4, paddingBottom: 4, paddingLeft: 8, paddingRight: 8, cornerRadius: 9999 });
      bindFill(favPill, 'color/bg/surface');
      favPill.appendChild(await makeText('♡', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
      topR.appendChild(favPill);
      topR.appendChild(makeBadge(badgeKind, badgeTxt));
      const pTag = al('HORIZONTAL', { paddingTop: 3, paddingBottom: 3, paddingLeft: 8, paddingRight: 8, cornerRadius: 9999 });
      pTag.fills = hexPaint('#193831', 0.78);
      pTag.appendChild(await makeText('12 صورة • خريطة', 'AR / Caption', { hex: '#FFFFFF' }));
      img.appendChild(pTag);

      const body = al('VERTICAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 14, paddingRight: 14, itemSpacing: 6, counterAxisAlignItems: 'MAX' });
      card.appendChild(body); body.layoutSizingHorizontal = 'FILL';
      body.appendChild(await makeText(price, 'AR / Price Card', { varColor: 'color/text/primary' }));
      if (equivNote) {
        const eq = al('HORIZONTAL', { paddingTop: 3, paddingBottom: 3, paddingLeft: 8, paddingRight: 8, cornerRadius: 6 });
        bindFill(eq, 'color/status/changes-bg');
        eq.appendChild(await makeText(equivNote, 'AR / Caption', { varColor: 'color/status/changes-fg' }));
        body.appendChild(eq);
      }
      body.appendChild(await makeText(title, 'AR / UI Label Bold', { width: 326, varColor: 'color/text/primary' }));
      body.appendChild(await makeText(loc, 'AR / Caption', { varColor: 'color/text/secondary' }));
      const spBox = al('HORIZONTAL', { paddingTop: 6, paddingBottom: 6, paddingLeft: 10, paddingRight: 10, cornerRadius: 8, primaryAxisAlignItems: 'MAX' });
      bindFill(spBox, 'color/bg/canvas');
      spBox.appendChild(await makeText(specs, 'AR / Caption', { varColor: 'color/text/primary' }));
      body.appendChild(spBox); spBox.layoutSizingHorizontal = 'FILL';
      return card;
    }

    // === ROW 1 (M01 - M04): DISCOVERY, SEARCH, FILTERS, MAP ===
    const m01 = await makeMobileShell('M01 — Mobile Home (الرئيسية)');
    secMob.appendChild(m01); m01.x = 60; m01.y = 80;
    const m01Hdr = al('HORIZONTAL', { paddingTop: 10, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    m01.appendChild(m01Hdr); m01Hdr.layoutSizingHorizontal = 'FILL'; bindFill(m01Hdr, 'color/bg/surface');
    m01Hdr.appendChild(makeBtn('Primary', 'md', '+ أضف عقارك'));
    m01Hdr.appendChild(await makeText('مكاني • مصر', 'AR / Heading H3', { varColor: 'color/brand/primary' }));

    const m01Hero = al('VERTICAL', { paddingTop: 18, paddingBottom: 20, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m01.appendChild(m01Hero); m01Hero.layoutSizingHorizontal = 'FILL'; m01Hero.fills = hexPaint('#193831');
    m01Hero.appendChild(await makeText('ابحث عن عقارك في مصر بثقة', 'AR / Heading H2', { width: 358, hex: '#FFFFFF' }));
    const m01Purp = al('HORIZONTAL', { itemSpacing: 8 });
    m01Hero.appendChild(m01Purp);
    for (const [lbl, act] of [['كمبوندات', false], ['للإيجار', false], ['للبيع', true]]) {
      const p = al('HORIZONTAL', { paddingTop: 6, paddingBottom: 6, paddingLeft: 14, paddingRight: 14, cornerRadius: 9999 });
      p.fills = act ? hexPaint('#FFFFFF') : hexPaint('#115E59');
      p.appendChild(await makeText(lbl, 'AR / Badge', act ? { varColor: 'color/brand/primary' } : { hex: '#CCFBF1' }));
      m01Purp.appendChild(p);
    }
    const m01Search = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 14, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 12 });
    bindFill(m01Search, 'color/bg/surface'); m01Hero.appendChild(m01Search); m01Search.layoutSizingHorizontal = 'FILL';
    m01Search.appendChild(await makeText('فلاتر ☰', 'AR / Badge', { varColor: 'color/brand/primary' }));
    m01Search.appendChild(await makeText('التجمع الخامس، زايد، الساحل...', 'AR / Body Default', { varColor: 'color/text/secondary' }));

    const m01Body = al('VERTICAL', { paddingTop: 16, paddingBottom: 16, paddingLeft: 16, paddingRight: 16, itemSpacing: 14, counterAxisAlignItems: 'MAX' });
    m01.appendChild(m01Body); m01Body.layoutSizingHorizontal = 'FILL';
    const m01Spon = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 14, itemSpacing: 4, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
    bindFill(m01Spon, 'color/accent/featured-bg'); bindStroke(m01Spon, 'color/accent/featured-fg', 1);
    m01Body.appendChild(m01Spon); m01Spon.layoutSizingHorizontal = 'FILL';
    m01Spon.appendChild(makeBadge('Featured', 'راعي المنطقة • HOME_BANNER'));
    m01Spon.appendChild(await makeText('كمبوند ميفيدا جاردنز — إعمار مصر (مقدم 10% • 7 سنوات)', 'AR / UI Label Bold', { width: 330, varColor: 'color/text/primary' }));

    m01Body.appendChild(await makeText('تصفح حسب الفئة والمدينة', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    const m01Cats = al('HORIZONTAL', { itemSpacing: 8 });
    m01Body.appendChild(m01Cats);
    for (const lbl of ['شاليهات 640', 'فيلات 520', 'شقق 1,850']) {
      const c = al('HORIZONTAL', { paddingTop: 7, paddingBottom: 7, paddingLeft: 12, paddingRight: 12, cornerRadius: 9999 });
      bindFill(c, 'color/bg/surface'); bindStroke(c, 'color/border/default', 1);
      c.appendChild(await makeText(lbl, 'AR / Badge', { varColor: 'color/text/primary' }));
      m01Cats.appendChild(c);
    }
    m01Body.appendChild(await makeText('عقارات مختارة الآن', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    const m01Card1 = await makeMobilePropertyCard('4,850,000 ج.م', 'شقة سوبر لوكس 3 غرف بحديقة — ميفيدا', 'التجمع الخامس • القاهرة الجديدة', '3 غرف • 2 حمام • 185 م² • الدور 4');
    m01Body.appendChild(m01Card1); m01Card1.layoutSizingHorizontal = 'FILL';
    const m01Card2 = await makeMobilePropertyCard('3,000 ج.م / يوم', 'شاليه صف أول بحر مفروش في مراسي', 'سيدي عبد الرحمن • الساحل الشمالي', '2 غرفة • 110 م² • 120 م للشاطئ', 'Pending', 'إيجار يومي • مصيفي', 'المكافئ ≈ 90,000 ج.م / شهر');
    m01Body.appendChild(m01Card2); m01Card2.layoutSizingHorizontal = 'FILL';
    const m01Tabs = await makeMobileTabs('home'); m01.appendChild(m01Tabs); m01Tabs.layoutSizingHorizontal = 'FILL';

    // M02: Mobile Search Results
    const m02 = await makeMobileShell('M02 — Mobile Search Results (نتائج البحث)');
    secMob.appendChild(m02); m02.x = 500; m02.y = 80;
    const m02Hdr = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    m02.appendChild(m02Hdr); m02Hdr.layoutSizingHorizontal = 'FILL'; bindFill(m02Hdr, 'color/bg/surface'); bindStroke(m02Hdr, 'color/border/default', 1);
    m02Hdr.appendChild(makeBadge('Pending', 'عرض الخريطة'));
    m02Hdr.appendChild(await makeText('شقق للإيجار • القاهرة الجديدة (418)', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));

    const m02Body = al('VERTICAL', { paddingTop: 14, paddingBottom: 16, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m02.appendChild(m02Body); m02Body.layoutSizingHorizontal = 'FILL';
    const m02Chips = al('HORIZONTAL', { itemSpacing: 8 });
    m02Body.appendChild(m02Chips);
    for (const [lbl, act] of [['الأقل سعراً ▾', false], ['3+ غرف', false], ['مفروش', true], ['الحي ▾', true]]) {
      const cp = al('HORIZONTAL', { paddingTop: 6, paddingBottom: 6, paddingLeft: 10, paddingRight: 10, cornerRadius: 9999 });
      bindFill(cp, act ? 'color/bg/brand-subtle' : 'color/bg/surface'); bindStroke(cp, act ? 'color/brand/primary' : 'color/border/default', 1);
      cp.appendChild(await makeText(lbl, 'AR / Badge', { varColor: act ? 'color/brand/primary' : 'color/text/primary' }));
      m02Chips.appendChild(cp);
    }
    const m02Save = al('HORIZONTAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 12, paddingRight: 12, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 10 });
    bindFill(m02Save, 'color/bg/brand-subtle'); bindStroke(m02Save, 'color/brand/primary', 1);
    m02Body.appendChild(m02Save); m02Save.layoutSizingHorizontal = 'FILL';
    m02Save.appendChild(makeBtn('Primary', 'md', 'حفظ التنبيه'));
    m02Save.appendChild(await makeText('تنبيه فوري Push عند انخفاض السعر ≥5%', 'AR / Caption', { width: 205, varColor: 'color/brand/primary' }));

    const m02Eq = al('VERTICAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 12, paddingRight: 12, cornerRadius: 10, counterAxisAlignItems: 'MAX' });
    bindFill(m02Eq, 'color/status/pending-bg');
    m02Body.appendChild(m02Eq); m02Eq.layoutSizingHorizontal = 'FILL';
    m02Eq.appendChild(await makeText('الترتيب يعمل بالمكافئ الشهري (monthlyEquivalentEgp): الشقة الشهرية تظهر قبل الشاليه اليومي.', 'AR / Caption', { width: 334, varColor: 'color/status/pending-fg' }));

    const m02Card1 = await makeMobilePropertyCard('15,000 ج.م / شهر', 'شقة مفروشة 3 غرف — الرحاب المرحلة 4', 'الرحاب • القاهرة الجديدة', '3 غرف • 2 حمام • 165 م² • مفروش');
    m02Body.appendChild(m02Card1); m02Card1.layoutSizingHorizontal = 'FILL';
    const m02Card2 = await makeMobilePropertyCard('24,500 ج.م / شهر', 'شقة فندقية حديثة قرب التسعين الشمالي', 'التجمع الخامس • القاهرة الجديدة', '2 غرفة • 140 م² • مكيفة بالكامل');
    m02Body.appendChild(m02Card2); m02Card2.layoutSizingHorizontal = 'FILL';
    const m02Tabs = await makeMobileTabs('search'); m02.appendChild(m02Tabs); m02Tabs.layoutSizingHorizontal = 'FILL';

    // M03: Mobile Bottom Sheet Filters
    const m03 = await makeMobileShell('M03 — Mobile Bottom Sheet Filters (فلاتر متقدمة)', 880);
    secMob.appendChild(m03); m03.x = 940; m03.y = 80;
    const m03Dim = al('VERTICAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 18, paddingRight: 18, counterAxisAlignItems: 'MAX' });
    m03.appendChild(m03Dim); m03Dim.layoutSizingHorizontal = 'FILL'; m03Dim.layoutSizingVertical = 'FILL'; m03Dim.fills = hexPaint('#193831', 0.42);
    m03Dim.appendChild(await makeText('نتائج البحث: القاهرة الجديدة (418)', 'AR / UI Label Bold', { hex: '#FFFFFF' }));
    const m03Sheet = al('VERTICAL', { paddingTop: 16, paddingBottom: 24, paddingLeft: 18, paddingRight: 18, itemSpacing: 14, cornerRadius: 24, counterAxisAlignItems: 'MAX' });
    bindFill(m03Sheet, 'color/bg/surface'); m03.appendChild(m03Sheet); m03Sheet.layoutSizingHorizontal = 'FILL';
    const handle = figma.createFrame(); handle.resize(44, 4); handle.cornerRadius = 9999; bindFill(handle, 'color/border/input');
    const hRow = al('HORIZONTAL', { primaryAxisAlignItems: 'CENTER' }); hRow.appendChild(handle); m03Sheet.appendChild(hRow); hRow.layoutSizingHorizontal = 'FILL';
    m03Sheet.appendChild(await makeText('تصفية نتائج البحث', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [k, v] of [['الغرض والفئة', 'للإيجار • شقق'], ['الموقع الهرمي', 'القاهرة ← القاهرة الجديدة ← التجمع الخامس'], ['نطاق السعر الشهري', '10,000 — 30,000 ج.م'], ['الغرف والتشطيب', '3+ غرف • مفروش بالكامل'], ['المرافق المطلوبة', 'مصعد • جراج • تكييف']]) {
      const fr = al('HORIZONTAL', { paddingTop: 11, paddingBottom: 11, paddingLeft: 12, paddingRight: 12, primaryAxisAlignItems: 'SPACE_BETWEEN', cornerRadius: 10 });
      bindFill(fr, 'color/bg/canvas'); bindStroke(fr, 'color/border/default', 1);
      m03Sheet.appendChild(fr); fr.layoutSizingHorizontal = 'FILL';
      fr.appendChild(await makeText(v, 'AR / Badge', { varColor: 'color/brand/primary' }));
      fr.appendChild(await makeText(k, 'AR / UI Label', { varColor: 'color/text/secondary' }));
    }
    const m03Btns = al('HORIZONTAL', { itemSpacing: 10 });
    m03Sheet.appendChild(m03Btns); m03Btns.layoutSizingHorizontal = 'FILL';
    const m03Reset = makeBtn('Outline', 'lg', 'مسح');
    const m03Apply = makeBtn('Primary', 'lg', 'عرض 418 نتيجة');
    m03Btns.appendChild(m03Reset);
    m03Btns.appendChild(m03Apply); m03Apply.layoutSizingHorizontal = 'FILL';

    // M04: Mobile MapLibre RN
    const m04 = await makeMobileShell('M04 — Mobile MapLibre RN & Peek Card (خريطة الموبايل)', 880);
    secMob.appendChild(m04); m04.x = 1380; m04.y = 80;
    const m04Top = al('HORIZONTAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 14, paddingRight: 14, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    m04.appendChild(m04Top); m04Top.layoutSizingHorizontal = 'FILL'; bindFill(m04Top, 'color/bg/surface');
    m04Top.appendChild(makeBtn('Outline', 'md', 'فلاتر ☰'));
    m04Top.appendChild(await makeText('160 عقاراً بالخريطة (bbox)', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));

    const m04Map = figma.createFrame(); m04Map.resize(390, 520);
    m04.appendChild(m04Map); m04Map.layoutSizingHorizontal = 'FILL'; m04Map.layoutSizingVertical = 'FILL'; m04Map.fills = hexPaint('#D3E5E1');
    const areaBtnM = al('HORIZONTAL', { paddingTop: 7, paddingBottom: 7, paddingLeft: 14, paddingRight: 14, cornerRadius: 9999 });
    bindFill(areaBtnM, 'color/bg/surface'); if (es['Elevation / Card']) await areaBtnM.setEffectStyleIdAsync(es['Elevation / Card'].id);
    areaBtnM.appendChild(await makeText('ابحث في هذه المنطقة', 'AR / Badge', { varColor: 'color/text/primary' }));
    m04Map.appendChild(areaBtnM); areaBtnM.x = 120; areaBtnM.y = 16;

    for (const [px, py, txt, bgV, fgV] of [[70, 120, '4.85M ج.م', 'color/brand/primary', 'color/text/on-primary'], [230, 180, '3.9M', 'color/bg/surface', 'color/text/primary'], [150, 290, '6.2M ★', 'color/accent/featured-fg', 'color/text/on-primary'], [260, 360, '42', 'color/brand/primary', 'color/text/on-primary']]) {
      const p = al('HORIZONTAL', { paddingTop: 5, paddingBottom: 5, paddingLeft: 10, paddingRight: 10, cornerRadius: 9999 });
      bindFill(p, bgV); if (es['Elevation / Subtle']) await p.setEffectStyleIdAsync(es['Elevation / Subtle'].id);
      p.appendChild(await makeText(txt, 'AR / Badge', { varColor: fgV }));
      m04Map.appendChild(p); p.x = px; p.y = py;
    }

    const m04Peek = al('VERTICAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 16, paddingRight: 16, itemSpacing: 6, counterAxisAlignItems: 'MAX' });
    bindFill(m04Peek, 'color/bg/surface'); bindStroke(m04Peek, 'color/border/default', 1);
    m04.appendChild(m04Peek); m04Peek.layoutSizingHorizontal = 'FILL';
    const pkTop = al('HORIZONTAL', { primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    m04Peek.appendChild(pkTop); pkTop.layoutSizingHorizontal = 'FILL';
    pkTop.appendChild(makeBadge('Published', 'EG-10492'));
    pkTop.appendChild(await makeText('4,850,000 ج.م', 'AR / Price Card', { varColor: 'color/brand/primary' }));
    m04Peek.appendChild(await makeText('شقة سوبر لوكس 3 غرف بحديقة — ميفيدا التجمع الخامس', 'AR / UI Label Bold', { width: 354, varColor: 'color/text/primary' }));
    m04Peek.appendChild(await makeText('3 غرف • 2 حمام • 185 م² • استلام فوري', 'AR / Caption', { varColor: 'color/text/secondary' }));
    const m04Tabs = await makeMobileTabs('map'); m04.appendChild(m04Tabs); m04Tabs.layoutSizingHorizontal = 'FILL';

    // === ROW 2 (M05 - M08): DETAILS, VIEWING/REVEAL, FAVORITES, AUTH+OTP ===
    const m05 = await makeMobileShell('M05 — Mobile Property Details (تفاصيل العقار الكاملة)');
    secMob.appendChild(m05); m05.x = 60; m05.y = 1480;
    const m05Img = al('VERTICAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 14, paddingRight: 14, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'MAX' });
    m05Img.resize(390, 230); m05.appendChild(m05Img); m05Img.layoutSizingHorizontal = 'FILL'; m05Img.layoutSizingVertical = 'FIXED'; m05Img.fills = hexPaint('#C4DBD6');
    const m05Top = al('HORIZONTAL', { primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    m05Img.appendChild(m05Top); m05Top.layoutSizingHorizontal = 'FILL';
    m05Top.appendChild(makeBadge('Featured', '♡ حفظ • مشاركة'));
    m05Top.appendChild(makeBadge('Published', '← رجوع'));
    const m05Cnt = al('HORIZONTAL', { paddingTop: 4, paddingBottom: 4, paddingLeft: 10, paddingRight: 10, cornerRadius: 9999 });
    m05Cnt.fills = hexPaint('#193831', 0.8); m05Cnt.appendChild(await makeText('1 / 12 صورة • EG-10492', 'AR / Caption', { hex: '#FFFFFF' }));
    m05Img.appendChild(m05Cnt);

    const m05Body = al('VERTICAL', { paddingTop: 16, paddingBottom: 16, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m05.appendChild(m05Body); m05Body.layoutSizingHorizontal = 'FILL';
    m05Body.appendChild(makeBadge('Featured', 'إعلان مميز • للبيع'));
    m05Body.appendChild(await makeText('4,850,000 ج.م', 'AR / Price Large', { varColor: 'color/brand/primary' }));
    m05Body.appendChild(await makeText('26,216 ج.م / م² • تقسيط 6 سنوات (مقدم 970,000 ج.م)', 'AR / Caption', { varColor: 'color/text/secondary' }));
    m05Body.appendChild(await makeText('شقة سوبر لوكس 3 غرف بحديقة خاصة في كمبوند ميفيدا — التجمع الخامس', 'AR / Heading H3', { width: 358, varColor: 'color/text/primary' }));
    const m05Specs = al('HORIZONTAL', { itemSpacing: 8 });
    m05Specs.layoutWrap = 'WRAP'; m05Specs.counterAxisSpacing = 8;
    m05Body.appendChild(m05Specs); m05Specs.layoutSizingHorizontal = 'FILL';
    for (const sp of ['185 م²', '3 غرف', '2 حمام', 'الدور 4', 'سوبر لوكس', 'استلام فوري']) {
      const p = al('HORIZONTAL', { paddingTop: 6, paddingBottom: 6, paddingLeft: 10, paddingRight: 10, cornerRadius: 8 });
      bindFill(p, 'color/bg/surface'); bindStroke(p, 'color/border/default', 1);
      p.appendChild(await makeText(sp, 'AR / Badge', { varColor: 'color/text/primary' }));
      m05Specs.appendChild(p);
    }
    m05Body.appendChild(await makeText('شقة أرضي مرتفع بحديقة خاصة 65 م² في ميفيدا، تكييف مركزي وجراج خاص تحت الأرض.', 'AR / Body Default', { width: 358, varColor: 'color/text/secondary' }));
    const m05MapBox = al('HORIZONTAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 14, paddingRight: 14, primaryAxisAlignItems: 'CENTER', cornerRadius: 12 });
    m05MapBox.fills = hexPaint('#DCEBE8'); bindStroke(m05MapBox, 'color/brand/primary', 1.5);
    m05Body.appendChild(m05MapBox); m05MapBox.layoutSizingHorizontal = 'FILL';
    m05MapBox.appendChild(await makeText('نطاق تقريبي ~300م — ميفيدا التجمع الخامس', 'AR / Badge', { varColor: 'color/brand/primary' }));

    const m05Lister = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 14, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 12 });
    bindFill(m05Lister, 'color/bg/surface'); bindStroke(m05Lister, 'color/border/default', 1);
    m05Body.appendChild(m05Lister); m05Lister.layoutSizingHorizontal = 'FILL';
    m05Lister.appendChild(makeBadge('Published', 'موثّق ✓'));
    m05Lister.appendChild(await makeText('أحمد منصور — النخبة العقارية', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));

    const m05Cta = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 20, paddingLeft: 14, paddingRight: 14, itemSpacing: 8 });
    bindFill(m05Cta, 'color/bg/surface'); bindStroke(m05Cta, 'color/border/default', 1);
    m05.appendChild(m05Cta); m05Cta.layoutSizingHorizontal = 'FILL';
    const c1 = makeBtn('Primary', 'md', 'إظهار الهاتف');
    const c2 = makeBtn('WhatsApp', 'md', 'واتساب');
    const c3 = makeBtn('Outline', 'md', 'معاينة');
    m05Cta.appendChild(c1); c1.layoutSizingHorizontal = 'FILL';
    m05Cta.appendChild(c2); c2.layoutSizingHorizontal = 'FILL';
    m05Cta.appendChild(c3);

    // M06: Mobile Contact Reveal & Viewing Scheduler
    const m06 = await makeMobileShell('M06 — Mobile Contact Reveal & Viewing Scheduler (حجز المعاينة)');
    secMob.appendChild(m06); m06.x = 500; m06.y = 1480;
    const m06B = al('VERTICAL', { paddingTop: 18, paddingBottom: 24, paddingLeft: 16, paddingRight: 16, itemSpacing: 14, counterAxisAlignItems: 'MAX' });
    m06.appendChild(m06B); m06B.layoutSizingHorizontal = 'FILL';
    m06B.appendChild(await makeText('التواصل وحجز المعاينة (EG-10492)', 'AR / Heading H3', { varColor: 'color/text/primary' }));

    const m06Phone = al('VERTICAL', { paddingTop: 16, paddingBottom: 16, paddingLeft: 16, paddingRight: 16, itemSpacing: 8, cornerRadius: 14, counterAxisAlignItems: 'MAX' });
    bindFill(m06Phone, 'color/bg/brand-subtle'); bindStroke(m06Phone, 'color/brand/primary', 1.5);
    m06B.appendChild(m06Phone); m06Phone.layoutSizingHorizontal = 'FILL';
    m06Phone.appendChild(makeBadge('Published', 'تم تسجيل الكشف • متبقي 29/30 اليوم'));
    m06Phone.appendChild(await makeText('+20 100 456 7890', 'Mono / Ref Code', { align: 'LEFT', fontSize: 22, varColor: 'color/text/primary' }));
    const m06Wa = makeBtn('WhatsApp', 'md', 'إرسال رسالة واتساب جاهزة');
    m06Phone.appendChild(m06Wa); m06Wa.layoutSizingHorizontal = 'FILL';

    m06B.appendChild(await makeText('اختر 1–3 مواعيد معاينة (توقيت القاهرة Africa/Cairo)', 'AR / UI Label Bold', { width: 358, varColor: 'color/text/primary' }));
    for (const [dt, st, conf] of [
      ['السبت 12 ديسمبر • 4:00 م — 5:00 م', 'مؤكد من المعلن (CONFIRMED)', true],
      ['الأحد 13 ديسمبر • 11:00 ص — 12:00 م', 'موعد مقترح (الجولة 1)', false],
      ['الإثنين 14 ديسمبر • 2:00 م — 3:00 م', 'موعد مقترح (الجولة 1)', false]
    ]) {
      const sl = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 14, itemSpacing: 4, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
      bindFill(sl, conf ? 'color/status/published-bg' : 'color/bg/surface');
      bindStroke(sl, conf ? 'color/status/published-border' : 'color/border/default', conf ? 1.5 : 1);
      m06B.appendChild(sl); sl.layoutSizingHorizontal = 'FILL';
      sl.appendChild(await makeText(dt, 'AR / UI Label Bold', { varColor: conf ? 'color/status/published-fg' : 'color/text/primary' }));
      sl.appendChild(await makeText(st, 'AR / Caption', { varColor: conf ? 'color/status/published-fg' : 'color/text/secondary' }));
    }
    const m06Sub = makeBtn('Primary', 'lg', 'تأكيد طلب المعاينة'); m06B.appendChild(m06Sub); m06Sub.layoutSizingHorizontal = 'FILL';

    // M07: Mobile Favorites & Saved Searches Push
    const m07 = await makeMobileShell('M07 — Mobile Favorites & Push Saved Searches (المفضلة والتنبيهات)', 880);
    secMob.appendChild(m07); m07.x = 940; m07.y = 1480;
    const m07B = al('VERTICAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m07.appendChild(m07B); m07B.layoutSizingHorizontal = 'FILL'; m07B.layoutSizingVertical = 'FILL';
    m07B.appendChild(await makeText('المفضلة وتنبيهات البحث المحفوظ', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    const m07TabsTop = al('HORIZONTAL', { paddingTop: 4, paddingBottom: 4, paddingLeft: 4, paddingRight: 4, itemSpacing: 4, cornerRadius: 10 });
    bindFill(m07TabsTop, 'color/bg/muted'); m07B.appendChild(m07TabsTop); m07TabsTop.layoutSizingHorizontal = 'FILL';
    const tFav = al('HORIZONTAL', { paddingTop: 8, paddingBottom: 8, primaryAxisAlignItems: 'CENTER', cornerRadius: 8 });
    tFav.appendChild(await makeText('المفضلة (6)', 'AR / Badge', { varColor: 'color/text/secondary' }));
    const tSs = al('HORIZONTAL', { paddingTop: 8, paddingBottom: 8, primaryAxisAlignItems: 'CENTER', cornerRadius: 8 });
    bindFill(tSs, 'color/bg/surface'); tSs.appendChild(await makeText('تنبيهات Push (3)', 'AR / Badge', { varColor: 'color/brand/primary' }));
    m07TabsTop.appendChild(tFav); tFav.layoutSizingHorizontal = 'FILL';
    m07TabsTop.appendChild(tSs); tSs.layoutSizingHorizontal = 'FILL';

    for (const [tit, sub, badge, txtB] of [
      ['شقق للبيع • التجمع الخامس (حتى 5.5M)', 'انخفاض السعر ≥5% • Push فوري ✓', 'Published', 'Push فوري مفعّل'],
      ['شاليهات الساحل الشمالي (إيجار يومي)', 'سيدي عبد الرحمن • ملخص يومي', 'Pending', 'إشعار يومي'],
      ['مفضلة: شقة ميفيدا 185 م² (EG-10492)', '4,850,000 ج.م • متاح الآن', 'Featured', 'في المفضلة']
    ]) {
      const c = al('VERTICAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 14, paddingRight: 14, itemSpacing: 6, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
      bindFill(c, 'color/bg/surface'); bindStroke(c, 'color/border/default', 1);
      m07B.appendChild(c); c.layoutSizingHorizontal = 'FILL';
      c.appendChild(makeBadge(badge, txtB));
      c.appendChild(await makeText(tit, 'AR / UI Label Bold', { width: 326, varColor: 'color/text/primary' }));
      c.appendChild(await makeText(sub, 'AR / Caption', { varColor: 'color/text/secondary' }));
    }
    const m07Tabs = await makeMobileTabs('fav'); m07.appendChild(m07Tabs); m07Tabs.layoutSizingHorizontal = 'FILL';

    // M08: Mobile Auth, Phone +20 OTP & Lister Upgrade
    const m08 = await makeMobileShell('M08 — Mobile Auth, +20 OTP & Upgrade (الدخول والتوثيق)');
    secMob.appendChild(m08); m08.x = 1380; m08.y = 1480;
    const m08B = al('VERTICAL', { paddingTop: 18, paddingBottom: 24, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m08.appendChild(m08B); m08B.layoutSizingHorizontal = 'FILL';
    m08B.appendChild(await makeText('تسجيل الدخول وتوثيق +20', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    m08B.appendChild(await makeText('جلسة مشفرة عبر expo-secure-store + Refresh Token Rotation.', 'AR / Caption', { width: 358, varColor: 'color/text/secondary' }));
    const gM = al('HORIZONTAL', { paddingTop: 11, paddingBottom: 11, primaryAxisAlignItems: 'CENTER', cornerRadius: 10 });
    bindFill(gM, 'color/bg/surface'); bindStroke(gM, 'color/border/input', 1);
    m08B.appendChild(gM); gM.layoutSizingHorizontal = 'FILL';
    gM.appendChild(await makeText('المتابعة بحساب Google (Android Native)', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
    m08B.appendChild(await makeInput('رقم الهاتف المصري (+20)', '+20 100 456 7890', 358));

    const waM = al('VERTICAL', { paddingTop: 10, paddingBottom: 10, paddingLeft: 12, paddingRight: 12, cornerRadius: 10, counterAxisAlignItems: 'MAX' });
    bindFill(waM, 'color/status/published-bg'); m08B.appendChild(waM); waM.layoutSizingHorizontal = 'FILL';
    waM.appendChild(await makeText('تم إرسال OTP عبر WhatsApp (تحويل SMS خلال 00:18)', 'AR / Caption', { width: 334, varColor: 'color/status/published-fg' }));

    const otpM = al('HORIZONTAL', { itemSpacing: 8, primaryAxisAlignItems: 'CENTER' });
    m08B.appendChild(otpM); otpM.layoutSizingHorizontal = 'FILL';
    for (const d of ['4', '8', '2', '9', '•', '•']) {
      const cell = al('HORIZONTAL', { primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER', cornerRadius: 8 });
      cell.resize(48, 46); cell.layoutSizingHorizontal = 'FIXED'; cell.layoutSizingVertical = 'FIXED';
      bindFill(cell, 'color/bg/surface'); bindStroke(cell, 'color/border/input', 1);
      cell.appendChild(await makeText(d, 'Mono / Ref Code', { align: 'CENTER', varColor: 'color/text/primary' }));
      otpM.appendChild(cell);
    }
    const m08Btn = makeBtn('Primary', 'lg', 'تأكيد الهاتف والترقية لمعلن'); m08B.appendChild(m08Btn); m08Btn.layoutSizingHorizontal = 'FILL';

    // === ROW 3 (M09 - M12): ACCOUNT/DELETE, WIZARD/CAMERA, LISTER LEADS, COMPOUNDS ===
    const m09 = await makeMobileShell('M09 — Mobile Account & In-App Deletion (حسابي وحذف الحساب)');
    secMob.appendChild(m09); m09.x = 60; m09.y = 2820;
    const m09B = al('VERTICAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m09.appendChild(m09B); m09B.layoutSizingHorizontal = 'FILL';
    m09B.appendChild(await makeText('حسابي في مكاني', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    const m09Prof = al('VERTICAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 14, paddingRight: 14, itemSpacing: 6, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
    bindFill(m09Prof, 'color/bg/surface'); bindStroke(m09Prof, 'color/border/default', 1);
    m09B.appendChild(m09Prof); m09Prof.layoutSizingHorizontal = 'FILL';
    m09Prof.appendChild(makeBadge('Published', 'سمسار موثّق (+20 OTP)'));
    m09Prof.appendChild(await makeText('أحمد منصور • شركة النخبة العقارية', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
    m09Prof.appendChild(await makeText('الحصة النشطة: 14 / 20 إعلان • 3 أيام تمييز متبقية', 'AR / Caption', { varColor: 'color/brand/primary' }));

    for (const rowLbl of ['إعلاناتي وإدارة العقارات', 'مواعيد المعاينة المؤكدة', 'باقتي وحصتي (بدون دفع إلكتروني)', 'تنسيق الأرقام: غربية (1,250,000)', 'اللغة (إعادة تشغيل التطبيق RTL/LTR)', 'سياسة الخصوصية (قانون 151/2020)']) {
      const r = al('HORIZONTAL', { paddingTop: 11, paddingBottom: 11, paddingLeft: 14, paddingRight: 14, primaryAxisAlignItems: 'SPACE_BETWEEN', cornerRadius: 10 });
      bindFill(r, 'color/bg/surface'); bindStroke(r, 'color/border/default', 1);
      m09B.appendChild(r); r.layoutSizingHorizontal = 'FILL';
      r.appendChild(await makeText('‹', 'AR / UI Label Bold', { varColor: 'color/text/muted' }));
      r.appendChild(await makeText(rowLbl, 'AR / UI Label', { varColor: 'color/text/primary' }));
    }
    const delBoxM = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 14, itemSpacing: 6, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
    bindFill(delBoxM, 'color/status/rejected-bg'); bindStroke(delBoxM, 'color/status/rejected-border', 1);
    m09B.appendChild(delBoxM); delBoxM.layoutSizingHorizontal = 'FILL';
    delBoxM.appendChild(await makeText('حذف الحساب نهائياً (متطلب App Store / Google Play)', 'AR / Badge', { varColor: 'color/status/rejected-fg' }));
    const m09DelBtn = makeBtn('Destructive', 'md', 'حذف حسابي وبياناتي');
    delBoxM.appendChild(m09DelBtn); m09DelBtn.layoutSizingHorizontal = 'FILL';
    const m09Tabs = await makeMobileTabs('account'); m09.appendChild(m09Tabs); m09Tabs.layoutSizingHorizontal = 'FILL';

    // M10: Mobile Lister 7-Step Wizard & HEIC Camera Upload
    const m10 = await makeMobileShell('M10 — Mobile Lister Wizard & HEIC Camera Upload (إضافة عقار)');
    secMob.appendChild(m10); m10.x = 500; m10.y = 2820;
    const m10B = al('VERTICAL', { paddingTop: 16, paddingBottom: 20, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m10.appendChild(m10B); m10B.layoutSizingHorizontal = 'FILL';
    const m10Top = al('HORIZONTAL', { primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    m10B.appendChild(m10Top); m10Top.layoutSizingHorizontal = 'FILL';
    m10Top.appendChild(makeBadge('Published', 'حفظ تلقائي v3'));
    m10Top.appendChild(await makeText('الخطوة 5 / 7: الصور والموقع', 'AR / Heading H3', { varColor: 'color/text/primary' }));

    const camCard = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 16, paddingRight: 16, itemSpacing: 6, primaryAxisAlignItems: 'CENTER', cornerRadius: 14 });
    bindFill(camCard, 'color/bg/brand-subtle'); bindStroke(camCard, 'color/brand/primary', 1.5);
    m10B.appendChild(camCard); camCard.layoutSizingHorizontal = 'FILL';
    camCard.appendChild(await makeText('التقاط بالكاميرا أو المعرض (expo-image-picker)', 'AR / UI Label Bold', { align: 'CENTER', varColor: 'color/brand/primary' }));
    camCard.appendChild(await makeText('تحويل تلقائي من HEIC إلى JPEG + حذف EXIF/GPS قبل الرفع لـ R2', 'AR / Caption', { align: 'CENTER', width: 320, varColor: 'color/text/secondary' }));

    const m10Tiles = al('HORIZONTAL', { itemSpacing: 10 });
    m10Tiles.layoutWrap = 'WRAP'; m10Tiles.counterAxisSpacing = 10;
    m10B.appendChild(m10Tiles); m10Tiles.layoutSizingHorizontal = 'FILL';
    for (const [stLbl, bgV, fgV] of [
      ['صورة الغلاف ★', 'color/brand/primary', 'color/text/on-primary'],
      ['حذف EXIF...', 'color/status/pending-bg', 'color/status/pending-fg'],
      ['رفع 68% PUT', 'color/bg/muted', 'color/text/primary'],
      ['تشابه pHash', 'color/status/changes-bg', 'color/status/changes-fg']
    ]) {
      const t = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 10, paddingRight: 10, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'MAX', cornerRadius: 10 });
      t.resize(174, 110); t.layoutSizingHorizontal = 'FIXED'; t.layoutSizingVertical = 'FIXED';
      bindFill(t, 'color/bg/muted'); bindStroke(t, 'color/border/default', 1);
      const b = al('HORIZONTAL', { paddingTop: 3, paddingBottom: 3, paddingLeft: 8, paddingRight: 8, cornerRadius: 9999 });
      bindFill(b, bgV); b.appendChild(await makeText(stLbl, 'AR / Caption', { varColor: fgV }));
      t.appendChild(b);
      t.appendChild(await makeText('processed-private', 'Mono / Ref Code', { align: 'LEFT', varColor: 'color/text/secondary' }));
      m10Tiles.appendChild(t);
    }
    m10B.appendChild(await makeInput('عنوان العقار بالعربية', 'شقة سوبر لوكس 3 غرف بحديقة — ميفيدا', 358));
    const m10Next = makeBtn('Primary', 'lg', 'التالي: المراجعة والإرسال (7/7) ←'); m10B.appendChild(m10Next); m10Next.layoutSizingHorizontal = 'FILL';

    // M11: Mobile Lister My Listings & Leads
    const m11 = await makeMobileShell('M11 — Mobile Lister Dashboard, Listings & Leads (إعلاناتي)');
    secMob.appendChild(m11); m11.x = 940; m11.y = 2820;
    const m11B = al('VERTICAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m11.appendChild(m11B); m11B.layoutSizingHorizontal = 'FILL';
    m11B.appendChild(await makeText('لوحة المعلن وإعلاناتي', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    const m11Kpi = al('HORIZONTAL', { itemSpacing: 10 });
    m11B.appendChild(m11Kpi); m11Kpi.layoutSizingHorizontal = 'FILL';
    for (const [kv, kl] of [['92 تواصل', 'هاتف وواتساب'], ['14 / 20', 'إعلانات نشطة']]) {
      const k = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 12, paddingRight: 12, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
      bindFill(k, 'color/bg/surface'); bindStroke(k, 'color/border/default', 1);
      m11Kpi.appendChild(k); k.layoutSizingHorizontal = 'FILL';
      k.appendChild(await makeText(kv, 'AR / Heading H3', { varColor: 'color/brand/primary' }));
      k.appendChild(await makeText(kl, 'AR / Caption', { varColor: 'color/text/secondary' }));
    }
    const m11Mod = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 14, itemSpacing: 4, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
    bindFill(m11Mod, 'color/status/changes-bg'); bindStroke(m11Mod, 'color/status/changes-border', 1);
    m11B.appendChild(m11Mod); m11Mod.layoutSizingHorizontal = 'FILL';
    m11Mod.appendChild(makeBadge('Changes', 'مطلوب تعديل • EG-10485'));
    m11Mod.appendChild(await makeText('يرجى توضيح الدور وإزالة الشعار من الصورة #3', 'AR / Caption', { width: 326, varColor: 'color/status/changes-fg' }));
    for (const [lTit, lSt, lBadge] of [
      ['طلب معاينة مؤكد • EG-10492', 'السبت 12 ديسمبر 4:00 م (القاهرة)', 'Published'],
      ['شاليه مراسي • EG-10509', 'قيد المراجعة من الفريق', 'Pending']
    ]) {
      const c = al('VERTICAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 14, itemSpacing: 6, cornerRadius: 12, counterAxisAlignItems: 'MAX' });
      bindFill(c, 'color/bg/surface'); bindStroke(c, 'color/border/default', 1);
      m11B.appendChild(c); c.layoutSizingHorizontal = 'FILL';
      c.appendChild(makeBadge(lBadge, lSt));
      c.appendChild(await makeText(lTit, 'AR / UI Label Bold', { width: 326, varColor: 'color/text/primary' }));
    }

    // M12: Mobile Compound Showcase & Advisor Lead
    const m12 = await makeMobileShell('M12 — Mobile Compound Showcase & Advisor Lead (الكمبوندات)');
    secMob.appendChild(m12); m12.x = 1380; m12.y = 2820;
    const m12Hero = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 16, paddingRight: 16, itemSpacing: 8, counterAxisAlignItems: 'MAX' });
    m12.appendChild(m12Hero); m12Hero.layoutSizingHorizontal = 'FILL'; m12Hero.fills = hexPaint('#193831');
    m12Hero.appendChild(makeBadge('Published', 'المطور: إعمار مصر'));
    m12Hero.appendChild(await makeText('كمبوند ميفيدا — التجمع الخامس', 'AR / Heading H2', { hex: '#FFFFFF' }));
    m12Hero.appendChild(await makeText('تبدأ من 4,850,000 ج.م • مقدم 10% وتقسيط 7 سنوات', 'AR / Caption', { width: 358, hex: '#CCFBF1' }));

    const m12B = al('VERTICAL', { paddingTop: 16, paddingBottom: 24, paddingLeft: 16, paddingRight: 16, itemSpacing: 12, counterAxisAlignItems: 'MAX' });
    m12.appendChild(m12B); m12B.layoutSizingHorizontal = 'FILL';
    m12B.appendChild(await makeText('احجز استشارة مع مستشار مكاني (مجاناً)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    m12B.appendChild(await makeInput('الاسم الكامل', 'سارة عبد الرحمن', 358));
    m12B.appendChild(await makeInput('رقم الهاتف (+20)', '+20 109 876 5432', 358));
    m12B.appendChild(await makeInput('الميزانية التقريبية', '5,000,000 — 8,000,000 ج.م', 358));
    const m12Btn = makeBtn('Primary', 'lg', 'إرسال طلب الاستشارة'); m12B.appendChild(m12Btn); m12Btn.layoutSizingHorizontal = 'FILL';

    let mobMaxX = 0, mobMaxY = 0;
    for (const ch of secMob.children) {
      mobMaxX = Math.max(mobMaxX, ch.x + ch.width);
      mobMaxY = Math.max(mobMaxY, ch.y + ch.height);
    }
    secMob.resizeWithoutConstraints(mobMaxX + 60, mobMaxY + 80);

    // =========================================================================
    // SECTION 10: REMAINING WEB, LEGAL & BILINGUAL/MOBILE-WEB PARITY
    // =========================================================================
    const secExtra = figma.createSection();
    secExtra.name = '10 — Public Lister Profile, Legal (Law 151/2020), English LTR & Mobile Web';
    secExtra.x = 0;
    secExtra.y = secMob.y + secMob.height + 100;

    // 7.1 Public Lister / Agency Profile (/ar/lister/[id])
    const scrAgency = al('VERTICAL', { name: '7.1 — Public Lister / Agency Profile (/ar/lister/[id]) (1440x900)' });
    scrAgency.resize(1440, 900); scrAgency.layoutSizingHorizontal = 'FIXED'; scrAgency.layoutSizingVertical = 'FIXED';
    bindFill(scrAgency, 'color/bg/canvas');
    secExtra.appendChild(scrAgency); scrAgency.x = 60; scrAgency.y = 80;
    scrAgency.appendChild(await makePublicHeader('sale'));

    const agBody = al('VERTICAL', { paddingTop: 28, paddingBottom: 40, paddingLeft: 80, paddingRight: 80, itemSpacing: 24, counterAxisAlignItems: 'MAX' });
    scrAgency.appendChild(agBody); agBody.layoutSizingHorizontal = 'FILL';

    const agBanner = al('HORIZONTAL', { paddingTop: 24, paddingBottom: 24, paddingLeft: 28, paddingRight: 28, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 16 });
    bindFill(agBanner, 'color/bg/surface'); bindStroke(agBanner, 'color/border/default', 1);
    agBody.appendChild(agBanner); agBanner.layoutSizingHorizontal = 'FILL';
    agBanner.appendChild(makeBtn('Primary', 'lg', 'تصفح إعلانات الوكالة (14)'));
    const agInfo = al('VERTICAL', { itemSpacing: 6, counterAxisAlignItems: 'MAX' });
    agInfo.appendChild(makeBadge('Published', 'وكالة عقارية موثّقة ✓'));
    agInfo.appendChild(await makeText('شركة النخبة للتسويق العقاري — القاهرة الجديدة والشيخ زايد', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    agInfo.appendChild(await makeText('عضو منذ 2026 • 14 إعلاناً منشوراً • معدل استجابة للمعاينات 94% خلال 24 ساعة', 'AR / Body Default', { varColor: 'color/text/secondary' }));
    agBanner.appendChild(agInfo);

    const agCards = al('HORIZONTAL', { itemSpacing: 24 });
    agBody.appendChild(agCards); agCards.layoutSizingHorizontal = 'FILL';
    agCards.appendChild(makeCard('4,850,000 ج.م', 'شقة سوبر لوكس 3 غرف بحديقة خاصة — ميفيدا'));
    agCards.appendChild(makeCard('6,200,000 ج.م', 'دوبلكس 260 م² بحري بالكامل — هايد بارك'));
    agCards.appendChild(makeCard('3,900,000 ج.م', 'شقة 160 م² قريبة من شارع التسعين الشمالي'));

    // 7.2 Static, Legal & Trust Pages (/how-it-works, /privacy, /terms)
    const scrLegal = al('VERTICAL', { name: '7.2 — Legal & Trust Pages (Privacy Law 151/2020 & Terms) (1440x900)' });
    scrLegal.resize(1440, 900); scrLegal.layoutSizingHorizontal = 'FIXED'; scrLegal.layoutSizingVertical = 'FIXED';
    bindFill(scrLegal, 'color/bg/canvas');
    secExtra.appendChild(scrLegal); scrLegal.x = 1560; scrLegal.y = 80;
    scrLegal.appendChild(await makePublicHeader('how'));

    const legBody = al('HORIZONTAL', { paddingTop: 32, paddingBottom: 40, paddingLeft: 80, paddingRight: 80, itemSpacing: 24, counterAxisAlignItems: 'MIN' });
    scrLegal.appendChild(legBody); legBody.layoutSizingHorizontal = 'FILL';

    for (const [lTit, lDesc, lBadge] of [
      ['سياسة الخصوصية وحماية البيانات (قانون 151 لسنة 2020)', '• حذف بيانات GPS وEXIF تلقائياً من جميع الصور قبل النشر.\n• عدم إظهار رقم الهاتف في HTML وحصره في طلبات مصادقة.\n• حق الحذف الفوري للحساب والبيانات عبر DELETE /v1/me.', 'Published'],
      ['شروط الاستخدام وإخلاء المسؤولية المالية', '• مكاني منصة إعلانات وتواصل عقاري ولا توفر أي بوابات دفع أو تحصيل إلكتروني.\n• جميع الاتفاقات المالية للباقات والوساطة تتم خارج الموقع بتعاقدات واضحة.\n• منع الإعلانات المكررة أو الوهمية مع بلاغات فورية.', 'Pending']
    ]) {
      const lc = al('VERTICAL', { paddingTop: 28, paddingBottom: 28, paddingLeft: 28, paddingRight: 28, itemSpacing: 14, cornerRadius: 16, counterAxisAlignItems: 'MAX' });
      bindFill(lc, 'color/bg/surface'); bindStroke(lc, 'color/border/default', 1);
      legBody.appendChild(lc); lc.layoutSizingHorizontal = 'FILL';
      lc.appendChild(makeBadge(lBadge, 'الامتثال المصري'));
      lc.appendChild(await makeText(lTit, 'AR / Heading H2', { width: 560, varColor: 'color/text/primary' }));
      lc.appendChild(await makeText(lDesc, 'AR / Body Large', { width: 560, varColor: 'color/text/secondary' }));
    }

    // 7.3 English LTR Parity (/en/sale/apartments/cairo/new-cairo)
    const scrEn = al('VERTICAL', { name: '7.3 — English LTR Parity (/en/sale/apartments/cairo/new-cairo) (1440x900)' });
    scrEn.resize(1440, 900); scrEn.layoutSizingHorizontal = 'FIXED'; scrEn.layoutSizingVertical = 'FIXED';
    bindFill(scrEn, 'color/bg/canvas');
    secExtra.appendChild(scrEn); scrEn.x = 3060; scrEn.y = 80;

    const enHdr = al('HORIZONTAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 64, paddingRight: 64, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    enHdr.resize(1440, 72); scrEn.appendChild(enHdr); enHdr.layoutSizingHorizontal = 'FILL'; enHdr.layoutSizingVertical = 'FIXED';
    bindFill(enHdr, 'color/bg/surface'); bindStroke(enHdr, 'color/border/default', 1);
    enHdr.appendChild(await makeText('Makani', 'EN / Heading H1', { align: 'LEFT', fontSize: 24, varColor: 'color/brand/primary' }));
    const enNav = al('HORIZONTAL', { itemSpacing: 28 });
    for (const l of ['For Sale', 'For Rent', 'Map Search', 'Compounds', 'Packages']) {
      enNav.appendChild(await makeText(l, 'EN / Body Default', { align: 'LEFT', varColor: l === 'For Sale' ? 'color/brand/primary' : 'color/text/secondary' }));
    }
    enHdr.appendChild(enNav);
    const enRight = al('HORIZONTAL', { itemSpacing: 12, counterAxisAlignItems: 'CENTER' });
    enRight.appendChild(await makeText('العربية', 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
    enRight.appendChild(makeBtn('Primary', 'md', '+ List Property'));
    enHdr.appendChild(enRight);

    const enBody = al('VERTICAL', { paddingTop: 28, paddingBottom: 40, paddingLeft: 80, paddingRight: 80, itemSpacing: 20, counterAxisAlignItems: 'MIN' });
    scrEn.appendChild(enBody); enBody.layoutSizingHorizontal = 'FILL';
    enBody.appendChild(await makeText('Home  /  For Sale  /  Apartments  /  Cairo  /  New Cairo  (dir="ltr")', 'EN / Body Default', { align: 'LEFT', varColor: 'color/text/secondary' }));
    enBody.appendChild(await makeText('Apartments for Sale in New Cairo — 418 Verified Listings', 'EN / Heading H1', { align: 'LEFT', varColor: 'color/text/primary' }));

    const enCards = al('HORIZONTAL', { itemSpacing: 24 });
    enBody.appendChild(enCards); enCards.layoutSizingHorizontal = 'FILL';
    for (const [ePrice, eTitle, eLoc, eSpecs] of [
      ['4,850,000 EGP', '3-Bedroom Garden Apartment — Mivida Compound', 'Fifth Settlement • New Cairo • Cairo', '3 Beds  •  2 Baths  •  185 sqm  •  Floor 4'],
      ['14,200,000 EGP', 'Standalone Villa 380 sqm — District 16', 'Sheikh Zayed • Giza', '5 Beds  •  4 Baths  •  380 sqm  •  Garden'],
      ['3,000 EGP / night', 'Sea-View Furnished Chalet — Marassi', 'Sidi Abdel Rahman • North Coast', '2 Beds  •  110 sqm  •  ≈ 90,000 EGP/mo']
    ]) {
      const ec = al('VERTICAL', { cornerRadius: 16 });
      ec.resize(400, 420); enCards.appendChild(ec);
      ec.layoutSizingHorizontal = 'FILL'; ec.layoutSizingVertical = 'HUG'; ec.clipsContent = true;
      bindFill(ec, 'color/bg/surface'); bindStroke(ec, 'color/border/default', 1);
      if (es['Elevation / Card']) await ec.setEffectStyleIdAsync(es['Elevation / Card'].id);
      const eImg = al('VERTICAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 14, paddingRight: 14, counterAxisAlignItems: 'MIN' });
      eImg.resize(400, 190); ec.appendChild(eImg); eImg.layoutSizingHorizontal = 'FILL'; eImg.layoutSizingVertical = 'FIXED';
      eImg.fills = hexPaint('#D6E4E1'); eImg.appendChild(makeBadge('Featured', 'Featured • For Sale'));
      const eB = al('VERTICAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 18, paddingRight: 18, itemSpacing: 8, counterAxisAlignItems: 'MIN' });
      ec.appendChild(eB); eB.layoutSizingHorizontal = 'FILL';
      eB.appendChild(await makeText(ePrice, 'EN / Heading H1', { align: 'LEFT', fontSize: 22, varColor: 'color/text/primary' }));
      eB.appendChild(await makeText(eTitle, 'EN / Body Default', { align: 'LEFT', width: 350, fontSize: 16, varColor: 'color/text/primary' }));
      eB.appendChild(await makeText(eLoc, 'EN / Body Default', { align: 'LEFT', varColor: 'color/text/secondary' }));
      eB.appendChild(await makeText(eSpecs, 'Mono / Ref Code', { align: 'LEFT', varColor: 'color/brand/primary' }));
    }

    // 7.4 Mobile Web Responsive Parity (390x844)
    const scrMobWeb = al('VERTICAL', { name: '7.4 — Mobile Web Responsive Parity (/ar on 390px Browser)' });
    scrMobWeb.resize(390, 844); scrMobWeb.layoutSizingHorizontal = 'FIXED'; scrMobWeb.layoutSizingVertical = 'FIXED';
    scrMobWeb.cornerRadius = 24; scrMobWeb.clipsContent = true;
    bindFill(scrMobWeb, 'color/bg/canvas'); bindStroke(scrMobWeb, 'color/border/default', 1.5);
    secExtra.appendChild(scrMobWeb); scrMobWeb.x = 4560; scrMobWeb.y = 80;
    const mwHdr = al('HORIZONTAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER' });
    scrMobWeb.appendChild(mwHdr); mwHdr.layoutSizingHorizontal = 'FILL'; bindFill(mwHdr, 'color/bg/surface'); bindStroke(mwHdr, 'color/border/default', 1);
    mwHdr.appendChild(makeBtn('Primary', 'md', 'القائمة ☰'));
    mwHdr.appendChild(await makeText('مكاني', 'AR / Heading H2', { varColor: 'color/brand/primary' }));
    const mwBody = al('VERTICAL', { paddingTop: 18, paddingBottom: 18, paddingLeft: 16, paddingRight: 16, itemSpacing: 14, counterAxisAlignItems: 'MAX' });
    scrMobWeb.appendChild(mwBody); mwBody.layoutSizingHorizontal = 'FILL';
    mwBody.appendChild(await makeText('Responsive Next.js Mobile Web (390px)', 'Mono / Ref Code', { align: 'LEFT', varColor: 'color/text/secondary' }));
    mwBody.appendChild(makeCard('4,850,000 ج.م', 'شقة سوبر لوكس 3 غرف — ميفيدا التجمع'));

    secExtra.resizeWithoutConstraints(5020, 1040);

    // =========================================================================
    // SECTION 07B: PHASE 1 / 3 / 4 / 5 REMAINING WEB FLOWS (4 SCREENS)
    // =========================================================================
    const secFill = figma.createSection();
    secFill.name = '07B — Phase 1, 3, 4 & 5 Completion (Register, Empty Search, Lister Leads & Availability)';
    secExtra.parent.appendChild(secFill);

    // 1.4 Register & Forgot Password (/ar/register & /ar/forgot-password)
    const scrReg = al('HORIZONTAL', { name: '1.4 — Auth: Register & Forgot Password (/ar/register & /forgot-password)' });
    scrReg.resize(1440, 900); scrReg.layoutSizingHorizontal = 'FIXED'; scrReg.layoutSizingVertical = 'FIXED';
    bindFill(scrReg, 'color/bg/canvas');
    secFill.appendChild(scrReg);

    const regLeft = al('VERTICAL', { paddingTop: 48, paddingBottom: 48, paddingLeft: 56, paddingRight: 56, itemSpacing: 18, counterAxisAlignItems: 'MAX', primaryAxisAlignItems: 'CENTER' });
    scrReg.appendChild(regLeft); regLeft.layoutSizingHorizontal = 'FILL'; regLeft.layoutSizingVertical = 'FILL';
    const forgotCard = al('VERTICAL', { paddingTop: 28, paddingBottom: 28, paddingLeft: 28, paddingRight: 28, itemSpacing: 14, cornerRadius: 16, counterAxisAlignItems: 'MAX' });
    forgotCard.resize(480, 100); forgotCard.layoutSizingHorizontal = 'FIXED'; forgotCard.layoutSizingVertical = 'HUG';
    bindFill(forgotCard, 'color/bg/surface'); bindStroke(forgotCard, 'color/border/default', 1);
    if (es['Elevation / Card']) await forgotCard.setEffectStyleIdAsync(es['Elevation / Card'].id);
    regLeft.appendChild(forgotCard);
    forgotCard.appendChild(makeBadge('Pending', 'استعادة كلمة المرور (/ar/forgot-password)'));
    forgotCard.appendChild(await makeText('إعادة تعيين كلمة المرور', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    forgotCard.appendChild(await makeText('أدخل بريدك الإلكتروني أو رقم الهاتف الموثق (+20) لإرسال رابط أو رمز الاستعادة (يُبطل الجلسات السابقة تلقائياً).', 'AR / Body Default', { width: 424, varColor: 'color/text/secondary' }));
    forgotCard.appendChild(await makeInput('البريد الإلكتروني أو +20', 'ahmed.mansour@makani.eg', 424));
    const fgBtn = makeBtn('Primary', 'lg', 'إرسال رمز إعادة التعيين');
    forgotCard.appendChild(fgBtn); fgBtn.layoutSizingHorizontal = 'FILL';

    const regRight = al('VERTICAL', { paddingTop: 48, paddingBottom: 48, paddingLeft: 56, paddingRight: 56, itemSpacing: 18, counterAxisAlignItems: 'CENTER', primaryAxisAlignItems: 'CENTER' });
    scrReg.appendChild(regRight); regRight.layoutSizingHorizontal = 'FILL'; regRight.layoutSizingVertical = 'FILL';
    const regCard = al('VERTICAL', { paddingTop: 28, paddingBottom: 28, paddingLeft: 28, paddingRight: 28, itemSpacing: 14, cornerRadius: 16, counterAxisAlignItems: 'MAX' });
    regCard.resize(480, 100); regCard.layoutSizingHorizontal = 'FIXED'; regCard.layoutSizingVertical = 'HUG';
    bindFill(regCard, 'color/bg/surface'); bindStroke(regCard, 'color/border/default', 1);
    if (es['Elevation / Card']) await regCard.setEffectStyleIdAsync(es['Elevation / Card'].id);
    regRight.appendChild(regCard);
    regCard.appendChild(makeBadge('Published', 'إنشاء حساب باحث جديد (/ar/register)'));
    regCard.appendChild(await makeText('إنشاء حساب مجاني في مكاني', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    regCard.appendChild(await makeInput('الاسم الكامل', 'سارة عبد الرحمن', 424));
    regCard.appendChild(await makeInput('البريد الإلكتروني', 'sara.abdelrahman@mail.com', 424));
    regCard.appendChild(await makeInput('كلمة المرور (Argon2id)', '••••••••••••', 424));
    regCard.appendChild(await makeText('☑ أوافق على شروط الاستخدام وسياسة الخصوصية (قانون 151/2020)', 'AR / Caption', { width: 424, varColor: 'color/text/secondary' }));
    const rgBtn = makeBtn('Primary', 'lg', 'إنشاء الحساب المجاني');
    regCard.appendChild(rgBtn); rgBtn.layoutSizingHorizontal = 'FILL';

    // 3.4 Search Empty State & Request Missing Area (/ar/search)
    const scrEmpty = al('VERTICAL', { name: '3.4 — Search Empty State & Request Missing Area (/ar/search)' });
    scrEmpty.resize(1440, 900); scrEmpty.layoutSizingHorizontal = 'FIXED'; scrEmpty.layoutSizingVertical = 'FIXED';
    bindFill(scrEmpty, 'color/bg/canvas');
    secFill.appendChild(scrEmpty);
    scrEmpty.appendChild(await makePublicHeader('sale'));
    const empBody = al('VERTICAL', { paddingTop: 48, paddingBottom: 48, paddingLeft: 80, paddingRight: 80, itemSpacing: 24, primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER' });
    scrEmpty.appendChild(empBody); empBody.layoutSizingHorizontal = 'FILL'; empBody.layoutSizingVertical = 'FILL';
    const empCard = al('VERTICAL', { paddingTop: 36, paddingBottom: 36, paddingLeft: 36, paddingRight: 36, itemSpacing: 16, cornerRadius: 16, counterAxisAlignItems: 'CENTER' });
    empCard.resize(780, 100); empCard.layoutSizingHorizontal = 'FIXED'; empCard.layoutSizingVertical = 'HUG';
    bindFill(empCard, 'color/bg/surface'); bindStroke(empCard, 'color/border/default', 1);
    empBody.appendChild(empCard);
    empCard.appendChild(makeBadge('Pending', 'حالة عدم وجود نتائج (noindex)'));
    empCard.appendChild(await makeText('لم نجد عقارات مطابقة تماماً لهذه الفلاتر حالياً', 'AR / Heading H2', { align: 'CENTER', varColor: 'color/text/primary' }));
    empCard.appendChild(await makeText('جرب توسيع نطاق السعر بنسبة 15%، أو تفعيل تنبيه «البحث المحفوظ» ليصلك إشعار فور نشر أي عقار مطابق، أو اقترح إضافة حي/كمبوند غير موجود.', 'AR / Body Large', { align: 'CENTER', width: 660, varColor: 'color/text/secondary' }));
    const empActions = al('HORIZONTAL', { itemSpacing: 12 });
    empActions.appendChild(makeBtn('Primary', 'lg', 'حفظ البحث وإعلامي فوراً'));
    empActions.appendChild(makeBtn('Secondary', 'lg', 'إعادة ضبط الفلاتر'));
    empActions.appendChild(makeBtn('Outline', 'lg', 'أضف منطقة أو كمبوند مفقود'));
    empCard.appendChild(empActions);

    // 4.4 Lister Leads & Confirmed Viewing Management (/ar/lister/leads)
    const scrLeads = al('VERTICAL', { name: '4.4 — Lister Leads, Contact Reveals & Viewing Confirmations (/ar/lister/leads)' });
    scrLeads.resize(1440, 900); scrLeads.layoutSizingHorizontal = 'FIXED'; scrLeads.layoutSizingVertical = 'FIXED';
    bindFill(scrLeads, 'color/bg/canvas');
    secFill.appendChild(scrLeads);
    scrLeads.appendChild(await makePublicHeader('sale'));
    const ldBody = al('VERTICAL', { paddingTop: 28, paddingBottom: 40, paddingLeft: 80, paddingRight: 80, itemSpacing: 20, counterAxisAlignItems: 'MAX' });
    scrLeads.appendChild(ldBody); ldBody.layoutSizingHorizontal = 'FILL';
    ldBody.appendChild(await makeText('العملاء وطلبات المعاينة للمعلن (/ar/lister/leads)', 'AR / Heading H1', { varColor: 'color/text/primary' }));
    const ldCard = al('VERTICAL', { paddingTop: 22, paddingBottom: 22, paddingLeft: 24, paddingRight: 24, itemSpacing: 14, cornerRadius: 16, counterAxisAlignItems: 'MAX' });
    bindFill(ldCard, 'color/bg/surface'); bindStroke(ldCard, 'color/border/default', 1);
    ldBody.appendChild(ldCard); ldCard.layoutSizingHorizontal = 'FILL';
    ldCard.appendChild(await makeText('طلبات المعاينة الواردة (توقيت القاهرة Africa/Cairo — حد أقصى 3 جولات)', 'AR / Heading H3', { varColor: 'color/text/primary' }));
    for (const [seeker, propRef, slots, st, stKind] of [
      ['محمد طارق • +20 102 555 8899', 'EG-10492 (شقة ميفيدا 185 م²)', 'المواعيد المقترحة: السبت 4:00 م | الأحد 11:00 ص', 'بانتظار تأكيدك (REQUESTED)', 'Changes'],
      ['ياسمين عادل • +20 111 440 2233', 'EG-10492 (شقة ميفيدا 185 م²)', 'الموعد المؤكد: الإثنين 14 ديسمبر 2:00 م', 'مؤكد (CONFIRMED)', 'Published'],
      ['كريم حسن (إظهار رقم + واتساب)', 'EG-10509 (شاليه مراسي)', 'كشف الرقم عبر المنصة منذ 25 دقيقة', 'Contact Reveal Event', 'Pending']
    ]) {
      const r = al('HORIZONTAL', { paddingTop: 14, paddingBottom: 14, paddingLeft: 18, paddingRight: 18, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 12 });
      bindFill(r, 'color/bg/canvas'); bindStroke(r, 'color/border/default', 1);
      ldCard.appendChild(r); r.layoutSizingHorizontal = 'FILL';
      const rBtns = al('HORIZONTAL', { itemSpacing: 8 });
      if (stKind === 'Changes') {
        rBtns.appendChild(makeBtn('Outline', 'md', 'اقتراح موعد بديل (Round 2)'));
        rBtns.appendChild(makeBtn('Primary', 'md', 'تأكيد السبت 4:00 م'));
      } else {
        rBtns.appendChild(makeBadge(stKind, st));
      }
      r.appendChild(rBtns);
      const rInf = al('VERTICAL', { itemSpacing: 3, counterAxisAlignItems: 'MAX' });
      rInf.appendChild(await makeText(`${seeker}  •  ${propRef}`, 'AR / UI Label Bold', { varColor: 'color/text/primary' }));
      rInf.appendChild(await makeText(slots, 'AR / Caption', { varColor: 'color/text/secondary' }));
      r.appendChild(rInf);
    }

    // 5.7 Phase 5 Availability Check & Contact Support (/ar/contact)
    const scrAvail = al('VERTICAL', { name: '5.7 — Phase 5 Availability Check & Contact Us (/ar/contact)' });
    scrAvail.resize(1440, 900); scrAvail.layoutSizingHorizontal = 'FIXED'; scrAvail.layoutSizingVertical = 'FIXED';
    bindFill(scrAvail, 'color/bg/canvas');
    secFill.appendChild(scrAvail);
    scrAvail.appendChild(await makePublicHeader('how'));
    const avBody = al('HORIZONTAL', { paddingTop: 32, paddingBottom: 40, paddingLeft: 80, paddingRight: 80, itemSpacing: 24, counterAxisAlignItems: 'MIN' });
    scrAvail.appendChild(avBody); avBody.layoutSizingHorizontal = 'FILL';

    const avCard = al('VERTICAL', { paddingTop: 28, paddingBottom: 28, paddingLeft: 28, paddingRight: 28, itemSpacing: 16, cornerRadius: 16, counterAxisAlignItems: 'MAX' });
    bindFill(avCard, 'color/bg/surface'); bindStroke(avCard, 'color/border/default', 1);
    avBody.appendChild(avCard); avCard.layoutSizingHorizontal = 'FILL';
    avCard.appendChild(makeBadge('Published', 'بوابة جودة السوق (Gate B ≥85%)'));
    avCard.appendChild(await makeText('فحص التوافر الدوري (availability_checks)', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    avCard.appendChild(await makeText('هل ما زال إعلانك EG-10492 (شقة ميفيدا 4,850,000 ج.م) متاحاً للبيع بنفس السعر؟', 'AR / Body Large', { width: 560, varColor: 'color/text/secondary' }));
    const avBtns = al('HORIZONTAL', { itemSpacing: 10 });
    avBtns.appendChild(makeBtn('Primary', 'lg', 'نعم، ما زال متاحاً ✓'));
    avBtns.appendChild(makeBtn('Outline', 'lg', 'تم البيع — أرشفة تلقائية'));
    avCard.appendChild(avBtns);

    const cntCard = al('VERTICAL', { paddingTop: 28, paddingBottom: 28, paddingLeft: 28, paddingRight: 28, itemSpacing: 14, cornerRadius: 16, counterAxisAlignItems: 'MAX' });
    bindFill(cntCard, 'color/bg/surface'); bindStroke(cntCard, 'color/border/default', 1);
    avBody.appendChild(cntCard); cntCard.layoutSizingHorizontal = 'FILL';
    cntCard.appendChild(await makeText('تواصل مع إدارة مكاني (حماية المستهلك)', 'AR / Heading H2', { varColor: 'color/text/primary' }));
    cntCard.appendChild(await makeInput('البريد الإلكتروني الرسمي', 'support@makani.eg', 560));
    cntCard.appendChild(await makeInput('عنوان الرسالة', 'استفسار عن توثيق وكالة عقارية أو باقة', 560));
    const cntBtn = makeBtn('Primary', 'lg', 'إرسال الرسالة'); cntCard.appendChild(cntBtn); cntBtn.layoutSizingHorizontal = 'FILL';

    // =========================================================================
    // SECTION 11: PHASE 7 — GROWTH & SCALE (COMPARE & AREA PRICE INDEX)
    // =========================================================================
    const secP7 = figma.createSection();
    secP7.name = '11 — Phase 7: Growth & Scale (Property Compare, Area Price Index & AI)';
    secExtra.parent.appendChild(secP7);

    // 8.1 Property Comparison (/ar/compare)
    const scrCmp = al('VERTICAL', { name: '8.1 — Property Side-by-Side Comparison (/ar/compare)' });
    scrCmp.resize(1440, 900); scrCmp.layoutSizingHorizontal = 'FIXED'; scrCmp.layoutSizingVertical = 'FIXED';
    bindFill(scrCmp, 'color/bg/canvas');
    secP7.appendChild(scrCmp);
    scrCmp.appendChild(await makePublicHeader('sale'));
    const cmBody = al('VERTICAL', { paddingTop: 28, paddingBottom: 40, paddingLeft: 80, paddingRight: 80, itemSpacing: 20, counterAxisAlignItems: 'MAX' });
    scrCmp.appendChild(cmBody); cmBody.layoutSizingHorizontal = 'FILL';
    cmBody.appendChild(makeBadge('Pending', 'المرحلة 7 — النمو والتوسع'));
    cmBody.appendChild(await makeText('مقارنة العقارات جنباً إلى جنب (/ar/compare)', 'AR / Heading H1', { varColor: 'color/text/primary' }));
    const cmpTbl = al('VERTICAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 24, paddingRight: 24, itemSpacing: 12, cornerRadius: 16, counterAxisAlignItems: 'MAX' });
    bindFill(cmpTbl, 'color/bg/surface'); bindStroke(cmpTbl, 'color/border/default', 1);
    cmBody.appendChild(cmpTbl); cmpTbl.layoutSizingHorizontal = 'FILL';
    for (const [metric, v1, v2, v3] of [
      ['المعيار', 'شقة ميفيدا (EG-10492)', 'شقة اللوتس (EG-10519)', 'دوبلكس هايد بارك (EG-10521)'],
      ['السعر الإجمالي', '4,850,000 ج.م', '4,400,000 ج.م', '6,200,000 ج.م'],
      ['سعر المتر', '26,216 ج.م / م²', '25,142 ج.م / م²', '23,846 ج.م / م²'],
      ['المساحة والغرف', '185 م² • 3 غرف • 2 حمام', '175 م² • 3 غرف • 2 حمام', '260 م² • 4 غرف • 3 حمام'],
      ['التشطيب والتسليم', 'سوبر لوكس • استلام فوري', 'ألترا لوكس • استلام فوري', 'نصف تشطيب • 2027']
    ]) {
      const r = al('HORIZONTAL', { paddingTop: 12, paddingBottom: 12, paddingLeft: 16, paddingRight: 16, primaryAxisAlignItems: 'SPACE_BETWEEN', cornerRadius: 10 });
      bindFill(r, metric === 'المعيار' ? 'color/bg/brand-subtle' : 'color/bg/canvas');
      cmpTbl.appendChild(r); r.layoutSizingHorizontal = 'FILL';
      r.appendChild(await makeText(v3, metric === 'المعيار' ? 'AR / UI Label Bold' : 'AR / Body Default', { varColor: 'color/text/primary' }));
      r.appendChild(await makeText(v2, metric === 'المعيار' ? 'AR / UI Label Bold' : 'AR / Body Default', { varColor: 'color/text/primary' }));
      r.appendChild(await makeText(v1, metric === 'المعيار' ? 'AR / UI Label Bold' : 'AR / Body Default', { varColor: 'color/brand/primary' }));
      r.appendChild(await makeText(metric, 'AR / UI Label Bold', { varColor: 'color/text/secondary' }));
    }

    // 8.2 Area Price Index & AI Assistant (/ar/price-index)
    const scrIdx = al('VERTICAL', { name: '8.2 — Area Price Index & AI Listing Assistant (/ar/price-index)' });
    scrIdx.resize(1440, 900); scrIdx.layoutSizingHorizontal = 'FIXED'; scrIdx.layoutSizingVertical = 'FIXED';
    bindFill(scrIdx, 'color/bg/canvas');
    secP7.appendChild(scrIdx);
    scrIdx.appendChild(await makePublicHeader('sale'));
    const ixBody = al('VERTICAL', { paddingTop: 28, paddingBottom: 40, paddingLeft: 80, paddingRight: 80, itemSpacing: 20, counterAxisAlignItems: 'MAX' });
    scrIdx.appendChild(ixBody); ixBody.layoutSizingHorizontal = 'FILL';
    ixBody.appendChild(await makeText('مؤشر أسعار المناطق في مصر + مساعد الأسعار الذكي', 'AR / Heading H1', { varColor: 'color/text/primary' }));
    const ixCards = al('HORIZONTAL', { itemSpacing: 20 });
    ixBody.appendChild(ixCards); ixCards.layoutSizingHorizontal = 'FILL';
    for (const [area, avgP, delta, badge] of [
      ['التجمع الخامس • القاهرة الجديدة', '26,400 ج.م / م²', '+8.4% آخر 6 أشهر', 'Published'],
      ['الشيخ زايد • الجيزة', '29,100 ج.م / م²', '+11.2% آخر 6 أشهر', 'Published'],
      ['سيدي عبد الرحمن • الساحل الشمالي', '48,500 ج.م / م²', '+14.0% موسم الصيف', 'Featured']
    ]) {
      const c = al('VERTICAL', { paddingTop: 22, paddingBottom: 22, paddingLeft: 22, paddingRight: 22, itemSpacing: 8, cornerRadius: 16, counterAxisAlignItems: 'MAX' });
      bindFill(c, 'color/bg/surface'); bindStroke(c, 'color/border/default', 1);
      ixCards.appendChild(c); c.layoutSizingHorizontal = 'FILL';
      c.appendChild(makeBadge(badge, delta));
      c.appendChild(await makeText(area, 'AR / Heading H3', { varColor: 'color/text/primary' }));
      c.appendChild(await makeText(avgP, 'AR / Price Large', { varColor: 'color/brand/primary' }));
      c.appendChild(await makeText('مشتق آلياً من النسخ المعتمدة في property_revisions', 'AR / Caption', { varColor: 'color/text/secondary' }));
    }
    const aiBox = al('HORIZONTAL', { paddingTop: 20, paddingBottom: 20, paddingLeft: 24, paddingRight: 24, primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', cornerRadius: 16 });
    bindFill(aiBox, 'color/bg/brand-subtle'); bindStroke(aiBox, 'color/brand/primary', 1.5);
    ixBody.appendChild(aiBox); aiBox.layoutSizingHorizontal = 'FILL';
    aiBox.appendChild(makeBtn('Primary', 'lg', 'توليد وصف إنجليزي/عربي ذكي'));
    const aiTxt = al('VERTICAL', { itemSpacing: 4, counterAxisAlignItems: 'MAX' });
    aiTxt.appendChild(await makeText('مساعد الذكاء الاصطناعي للمعلنين (Phase 7 AI Assistant)', 'AR / Heading H3', { varColor: 'color/brand/primary' }));
    aiTxt.appendChild(await makeText('النطاق السعري المقترح لوحدتك (185 م² بالتجمع الخامس): 4,650,000 — 5,050,000 ج.م مع كشف تلقائي للاحتيال.', 'AR / Body Default', { varColor: 'color/text/primary' }));
    aiBox.appendChild(aiTxt);

    // =========================================================================
    // FULL-FILE ORGANIZER & TIDIER ACROSS ALL 3 PAGES (00, 01, 02)
    // =========================================================================
    function getSectionOrderWeight(name) {
      const m = name.match(/^(\d+[A-Z]?)/);
      if (!m) return 999;
      const num = parseInt(m[1], 10);
      const suffix = m[1].replace(/\d+/g, '');
      return num * 10 + (suffix ? suffix.charCodeAt(0) - 64 : 0);
    }

    async function organizePage(page) {
      await figma.setCurrentPageAsync(page);
      // Clean subtle light workspace canvas background
      page.backgrounds = [{ type: 'SOLID', color: { r: 242 / 255, g: 240 / 255, b: 235 / 255 } }];

      const sections = page.children
        .filter(n => n.type === 'SECTION')
        .sort((a, b) => getSectionOrderWeight(a.name) - getSectionOrderWeight(b.name));

      // Tidy internal grid of every section so nothing overflows or overlaps
      for (const sec of sections) {
        const isMobileSec = sec.name.startsWith('09 —');
        const isFoundOrComp = sec.name.startsWith('00 —') || sec.name.startsWith('01 —') || sec.name.startsWith('02 —');
        if (!isFoundOrComp) {
          const items = [...sec.children];
          const colsCount = isMobileSec ? 4 : 3;
          const colGap = isMobileSec ? 56 : 80;
          const rowGap = 100;
          const padX = 64;
          const padTop = 88;
          let curX = padX;
          let curY = padTop;
          let rowMaxH = 0;

          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (i > 0 && i % colsCount === 0) {
              curX = padX;
              curY += rowMaxH + rowGap;
              rowMaxH = 0;
            }
            item.x = curX;
            item.y = curY;
            curX += item.width + colGap;
            rowMaxH = Math.max(rowMaxH, item.height);
          }
        }

        let maxX = 0;
        let maxY = 0;
        for (const ch of sec.children) {
          maxX = Math.max(maxX, ch.x + ch.width);
          maxY = Math.max(maxY, ch.y + ch.height);
        }
        if (sec.children.length > 0) {
          sec.resizeWithoutConstraints(maxX + 64, maxY + 64);
        }
      }

      // Stack all sections cleanly at x = 0 with 140px vertical gap
      let pageY = 0;
      for (const sec of sections) {
        sec.x = 0;
        sec.y = pageY;
        pageY += sec.height + 140;
      }

      // Order Layers panel top-to-bottom (last child appears at top of Figma Layers list)
      for (const sec of [...sections].reverse()) {
        page.appendChild(sec);
      }

      return sections.length;
    }

    let totalSections = 0;
    for (const pg of figma.root.children) {
      totalSections += await organizePage(pg);
    }

    // Focus final view on Page 02 neatly organized sections
    await figma.setCurrentPageAsync(p3);
    const p3Sections = p3.children.filter(n => n.type === 'SECTION');
    if (p3Sections.length) figma.viewport.scrollAndZoomIntoView(p3Sections);

    figma.notify(`✅ اكتمل 100% من المشروع (المراحل 0–7) وتم ترتيب وتنظيم ${totalSections} قسماً عبر 3 صفحات بنجاح!`, { timeout: 6000 });
    figma.closePlugin('Makani 100% Complete & Organized across all 3 pages.');
  } catch (err) {
    figma.notify('❌ خطأ أثناء التنفيذ: ' + (err?.message || String(err)), { error: true });
    figma.closePlugin('Failed: ' + (err?.message || String(err)));
  }
})();
