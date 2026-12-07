(function() {
  // Session tracking to immediately kill any running zombie loops
  window.__cambridgeSessionId = (window.__cambridgeSessionId || 0) + 1;
  const currentSessionId = window.__cambridgeSessionId;

  function startCambridgeAgent() {
    const old = document.getElementById('acw-widget');
    if (old) old.remove();

    console.clear();
    console.log(`[AGENT-WITH-CAM] Khởi động V18.3 Omni-Auto (Session #${currentSessionId})...`);

    const state = {
      speed: 'normal',
      tasksDone: 0,
      questionsAnswered: 0,
      isPaused: false,
      isMinimized: false,
      soundEnabled: true,
      autoNextActivity: true
    };

    // Lucide SVG Icon Library (inline để không bị CSP chặn trên Cambridge One)
    const icon = (name, size = 14, cls = '') => {
      const paths = {
        zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
        pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
        play: '<polygon points="6 3 20 12 6 21 6 3"/>',
        x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
        check: '<path d="M20 6 9 17l-5-5"/>',
        checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
        volume2: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
        volumeX: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>',
        minimize: '<path d="M5 12h14"/>',
        maximize: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
        skipForward: '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>',
        layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
        sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
        loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>'
      };
      return `<svg class="acw-ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
    };

    const sleep = (ms) => {
      let factor = 1;
      if (state.speed === 'turbo') factor = 0.4;
      else if (state.speed === 'human') factor = 2.5;
      return new Promise(r => setTimeout(r, ms * factor));
    };

    function cleanHtml(raw) {
      return (raw || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    }
    function cleanBracketedWord(w) {
      return (w || '').replace(/[{}]/g, '').trim();
    }
    const cleanStr = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    function isVisible(el) {
      if (!el || !el.isConnected) return false;
      const win = el.ownerDocument?.defaultView || window;
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const style = win.getComputedStyle(cur);
        if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
          return false;
        }
        cur = cur.parentElement;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    function getXmlString(val) {
      if (!val) return '';
      if (typeof val === 'string') return val;
      if (typeof val === 'object') {
        if (val.documentElement || val.nodeType) {
          try { return new XMLSerializer().serializeToString(val); } catch(e) {}
        }
        if (typeof val.xml === 'string') return val.xml;
        try { return String(val); } catch(e) {}
      }
      return '';
    }

    function playSuccessSound() {
      if (!state.soundEnabled) return;
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.09, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } catch(e) {}
    }

    // 1. TÌM CHÍNH XÁC BƯỚC ĐANG HOẠT ĐỘNG
    function getActiveStepIndex(ctx) {
      const parentDoc = ctx.parentDoc || document;
      const doc = ctx.doc || document;

      const selectors = [
        'li.step.current',
        '.step.current',
        '.step.active:not(.completed)',
        '.step-item.active',
        '.pagination .active',
        '[aria-current="step"]',
        '.current-step',
        'li.active[data-step]'
      ];

      for (const sel of selectors) {
        const el = parentDoc.querySelector(sel) || doc.querySelector(sel);
        if (el) {
          const num = parseInt(el.innerText.trim());
          if (!isNaN(num) && num >= 1) return num - 1;
        }
      }

      const candidateNodes = Array.from(parentDoc.querySelectorAll('button, div, span, li, a'));
      for (const el of candidateNodes) {
        const txt = (el.innerText || '').trim();
        if (/^[1-9]\d?$/.test(txt)) {
          if (
            el.classList.contains('current') ||
            (el.classList.contains('active') && !el.classList.contains('completed')) ||
            el.getAttribute('aria-selected') === 'true'
          ) {
            const num = parseInt(txt);
            if (!isNaN(num) && num >= 1) return num - 1;
          }
        }
      }

      return -1;
    }

    function getTrulyActiveInteraction(ctx) {
      const doc = ctx.doc;
      const inters = Array.from(doc.querySelectorAll('.interaction'));
      if (inters.length === 0) return doc.body;
      if (inters.length === 1) return inters[0];

      const visibleInters = inters.filter(isVisible);
      if (visibleInters.length === 1) return visibleInters[0];

      const stepIdx = getActiveStepIndex(ctx);
      if (stepIdx >= 0 && inters[stepIdx] && isVisible(inters[stepIdx])) {
        return inters[stepIdx];
      }

      if (visibleInters.length > 0) return visibleInters[0];
      if (stepIdx >= 0 && inters[stepIdx]) return inters[stepIdx];
      return inters[0];
    }

    // 2. GIẢI ĐÁP ÁN QUA LICENSE SERVER (THIN CLIENT — KHÔNG LƯU LOGIC PARSE Ở TRÌNH DUYỆT)
    const serverSolveCache = new Map();
    let reqCounter = 0;

    function requestServerSolve(xmlString) {
      return new Promise((resolve) => {
        const reqId = 'acw_' + (++reqCounter) + '_' + Date.now();
        const timer = setTimeout(() => {
          window.removeEventListener('message', onMsg);
          resolve({ ok: false, error: 'Hết thời gian kết nối License Server.' });
        }, 8000);

        function onMsg(event) {
          if (event.source !== window || !event.data || event.data.source !== 'ACW_CONTENT' || event.data.reqId !== reqId) return;
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          resolve(event.data.resp || { ok: false, error: 'Không có phản hồi từ server.' });
        }

        window.addEventListener('message', onMsg);
        window.postMessage({ source: 'ACW_INJECTED', reqId, type: 'SOLVE_XML', xml: xmlString }, '*');
      });
    }

    async function parseQtiItem(xmlInput, cacheKey = '') {
      const xmlString = getXmlString(xmlInput);
      if (!xmlString) return { type: null, answers: [], identifiers: [], dragPairs: [] };
      const key = cacheKey || xmlString.slice(0, 120);
      if (serverSolveCache.has(key)) return serverSolveCache.get(key);

      const resp = await requestServerSolve(xmlString);
      if (!resp || !resp.ok) {
        return { type: null, answers: [], identifiers: [], dragPairs: [], licenseError: resp?.error || 'License không hợp lệ.' };
      }
      const parsed = resp.result || { type: null, answers: [], identifiers: [], dragPairs: [] };
      serverSolveCache.set(key, parsed);
      return parsed;
    }

    // 3. KHỚP FILE XML ĐỊNH DANH
    function getOrderedQtiKeys(ajaxData) {
      if (!ajaxData || typeof ajaxData !== 'object') return [];
      const orderedKeys = [];

      const manifestKey = Object.keys(ajaxData).find(k => k.toLowerCase().endsWith('imsmanifest.xml'));
      if (manifestKey) {
        const manifestRaw = getXmlString(ajaxData[manifestKey]);
        if (manifestRaw) {
          try {
            const qti = new DOMParser().parseFromString(manifestRaw, 'text/xml');
            const resources = Array.from(qti.querySelectorAll('resource[type*="qti"], resource[type*="imsqti"]'));
            resources.forEach(r => {
              const href = r.getAttribute('href');
              if (!href) return;
              const matchedKey = Object.keys(ajaxData).find(k => k === href || k.endsWith('/' + href) || href.endsWith('/' + k));
              if (matchedKey && !orderedKeys.includes(matchedKey)) {
                orderedKeys.push(matchedKey);
              }
            });
          } catch(e) {}
        }
      }

      if (orderedKeys.length === 0) {
        const allXmlKeys = Object.keys(ajaxData).filter(k => {
          if (!k.toLowerCase().endsWith('.xml')) return false;
          const text = getXmlString(ajaxData[k]);
          return text.includes('assessmentItem');
        });
        allXmlKeys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        orderedKeys.push(...allXmlKeys);
      }

      if (orderedKeys.length === 0) {
        const allXmlKeys = Object.keys(ajaxData).filter(
          k => k.toLowerCase().endsWith('.xml') && !k.toLowerCase().includes('manifest') && !k.toLowerCase().includes('learningobjectinfo')
        );
        allXmlKeys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        orderedKeys.push(...allXmlKeys);
      }

      return orderedKeys;
    }

    function getDeterministicQtiForCurrentScreen(ctx, ajaxData) {
      if (!ajaxData || typeof ajaxData !== 'object') return null;
      const orderedKeys = getOrderedQtiKeys(ajaxData);
      if (orderedKeys.length === 0) return null;

      const inter = getTrulyActiveInteraction(ctx);
      const activeStepIdx = getActiveStepIndex(ctx);

      if (inter) {
        const domIds = new Set();
        Array.from(inter.querySelectorAll('*')).forEach(el => {
          if (el.id && el.id.length > 2) domIds.add(el.id);
          if (el.name) domIds.add(el.name);
          const dataId = el.getAttribute('data-identifier') || el.getAttribute('data-item-id') || el.getAttribute('data-id');
          if (dataId) domIds.add(dataId);
        });

        for (const key of orderedKeys) {
          const xmlRaw = getXmlString(ajaxData[key]);
          for (const id of domIds) {
            if (id && (xmlRaw.includes('identifier="' + id + '"') || xmlRaw.includes('responseIdentifier="' + id + '"') || xmlRaw.includes('id="' + id + '"'))) {
              return { key, xml: xmlRaw, matchMethod: 'identifier_exact' };
            }
          }
        }

        const visibleScreenText = cleanHtml(inter.innerText || '');
        const screenTokens = visibleScreenText
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(w => w.length >= 4);

        if (screenTokens.length >= 2) {
          const uniqueScreenTokens = Array.from(new Set(screenTokens));
          let bestKey = null;
          let bestScore = 0;
          let secondScore = 0;

          for (const key of orderedKeys) {
            const xmlRaw = getXmlString(ajaxData[key]);
            try {
              const qti = new DOMParser().parseFromString(xmlRaw, 'text/xml');
              const bodyEl = qti.querySelector('itemBody') || qti.documentElement;
              const xmlText = cleanHtml(bodyEl ? bodyEl.textContent : '').toLowerCase();
              if (!xmlText) continue;

              let hits = 0;
              for (const tok of uniqueScreenTokens) {
                if (xmlText.includes(tok)) hits++;
              }
              const ratio = hits / uniqueScreenTokens.length;
              const score = hits * 10 + ratio * 100;
              if (score > bestScore) {
                secondScore = bestScore;
                bestScore = score;
                bestKey = key;
              } else if (score > secondScore) {
                secondScore = score;
              }
            } catch(e) {}
          }

          if (bestKey && bestScore >= 60 && bestScore > secondScore * 1.15) {
            return { key: bestKey, xml: getXmlString(ajaxData[bestKey]), matchMethod: 'prompt_text_exact' };
          }
        }
      }

      if (activeStepIdx >= 0 && orderedKeys[activeStepIdx]) {
        const key = orderedKeys[activeStepIdx];
        return { key, xml: getXmlString(ajaxData[key]), matchMethod: 'manifest_sequence' };
      }

      const fallbackKey = orderedKeys[0];
      return { key: fallbackKey, xml: getXmlString(ajaxData[fallbackKey]), matchMethod: 'fallback_first' };
    }

    // Helper tìm các ô trống cho Gap Match VÀ Match/Category
    function findDropTargets(inter, doc, isMatchType = false) {
      const primarySel = '.gap_match_gap_view';
      let targets = Array.from(inter.querySelectorAll(primarySel))
        .filter(t => isVisible(t) && !t.closest('#acw-widget'));

      if (targets.length === 0 && inter !== doc.body) {
        targets = Array.from(doc.querySelectorAll(primarySel))
          .filter(t => isVisible(t) && !t.closest('#acw-widget'));
      }

      if (targets.length > 0) return targets;

      // Dạng Match / Category ("Choose the words for the category"):
      const isWordBankSlot = (el) =>
        el.classList.contains('gap_match_gap_text_view') ||
        el.classList.contains('drag_pool_item') ||
        !!el.closest('.drag_pool, .word_pool, .drags, .gap_match_drags, .match_drags, .source_pool, ul.drags');

      const scopes = inter !== doc.body ? [inter, doc] : [doc];
      for (const scope of scopes) {
        // 1. Ưu tiên cao nhất: Tìm đúng các hộp category theo .category_title -> lấy các ô thả BÊN TRONG hộp đó
        const catTitles = Array.from(scope.querySelectorAll('.category_title, [class*="category_title"], [class*="category__title"]'))
          .filter(el => isVisible(el) && !el.closest('#acw-widget'));

        if (catTitles.length > 0) {
          const catSlots = [];
          catTitles.forEach(titleEl => {
            const catName = cleanStr(titleEl.innerText || titleEl.textContent || '');
            let box = titleEl.parentElement;
            for (let depth = 0; depth < 3 && box && box !== scope && box !== doc.body; depth++) {
              const found = Array.from(box.querySelectorAll('.drop_area, .droppable, .drop_item_zone, .ui-droppable'))
                .filter(s => isVisible(s) && !s.closest('#acw-widget') && !isWordBankSlot(s) && !s.contains(titleEl));
              if (found.length > 0) {
                const dedup = found.filter(el => !found.some(other => other !== el && other.contains(el)));
                dedup.forEach(slot => {
                  slot.__acwCategory = catName;
                  if (!catSlots.includes(slot)) catSlots.push(slot);
                });
                break;
              }
              box = box.parentElement;
            }
          });
          if (catSlots.length > 0) return catSlots;
        }

        // 2. Fallback: chỉ lấy các ô đang chứa placeholder màu xám (không bao giờ lấy nhầm 6 thẻ từ ở dưới!)
        const phs = Array.from(scope.querySelectorAll('.droppable__placeholder, .place_holder'))
          .filter(ph => isVisible(ph) && !ph.closest('#acw-widget') && !isWordBankSlot(ph));
        if (phs.length > 0) {
          const promoted = phs.map(ph => ph.closest('.drop_area, .drop_item_zone, .ui-droppable, .droppable') || ph);
          return Array.from(new Set(promoted));
        }
      }

      const fallbackSel = '.gap, .drop_target, .ui-droppable, [id^="gap_"], [data-identifier*="gap"], [data-identifier*="GAP"]';
      let fb = Array.from(inter.querySelectorAll(fallbackSel))
        .filter(t => isVisible(t) && !t.closest('#acw-widget') && !t.closest('.listbox__choices') && !isWordBankSlot(t));
      if (fb.length === 0 && inter !== doc.body) {
        fb = Array.from(doc.querySelectorAll(fallbackSel))
          .filter(t => isVisible(t) && !t.closest('#acw-widget') && !t.closest('.listbox__choices') && !isWordBankSlot(t));
      }
      return Array.from(new Set(fb));
    }

    // Tìm ô trống thuộc đúng Category (khi có nhiều nhóm như "since" và "for")
    function pickTargetForCategory(dropTargets, categoryText, usedTargets) {
      const isEmptySlot = (dt) => {
        const ph = dt.querySelector('.droppable__placeholder, .place_holder');
        if (ph && isVisible(ph)) return true;
        return cleanStr(dt.innerText || dt.textContent || '').length === 0;
      };

      const emptySlots = dropTargets.filter(dt => !usedTargets.has(dt) && isEmptySlot(dt));
      const pool = emptySlots.length > 0 ? emptySlots : dropTargets.filter(dt => !usedTargets.has(dt));
      if (pool.length === 0) return dropTargets[0] || null;

      const catClean = cleanStr(categoryText);
      if (catClean) {
        const tagged = pool.find(dt => dt.__acwCategory === catClean);
        if (tagged) return tagged;

        for (const dt of pool) {
          let p = dt.parentElement;
          for (let depth = 0; depth < 4 && p; depth++, p = p.parentElement) {
            const headerEl = p.querySelector('.category_title, h1, h2, h3, h4, .title, .heading, .label, [class*="category_title"], [class*="header"], [class*="title"]');
            if (headerEl && cleanStr(headerEl.innerText || headerEl.textContent || '') === catClean) {
              return dt;
            }
          }
        }
      }

      return pool[0];
    }

    const isDropSlotNode = (node) => !!(
      node && node.classList && (
        node.classList.contains('drop_area') ||
        node.classList.contains('drop_item_zone') ||
        node.classList.contains('ui-droppable') ||
        node.classList.contains('gap_match_gap_text_view') ||
        node.classList.contains('gap_match_gap_view') ||
        node.classList.contains('drag_holder') ||
        node.classList.contains('droppable')
      )
    );

    function unwrapDragFromSlot(el, $) {
      if (!el) return el;
      if (isDropSlotNode(el)) {
        const dragCandidates = Array.from(el.querySelectorAll(
          '.drag_item, .ui-draggable, .drag_holder button.drag_element, .drag_holder .drag_element, button.drag_element.gap_match_drag, .drag_element, .draggable, [draggable="true"]'
        )).filter(c => !c.closest('.width-measure') && !isDropSlotNode(c) && isVisible(c));

        if (dragCandidates.length > 0) return dragCandidates[0];

        const holder = el.querySelector('.drag_holder, .droppable') || el;
        if ($) {
          const mvcChild = Array.from(holder.querySelectorAll('*')).find(c => !c.closest('.width-measure') && !isDropSlotNode(c) && isVisible(c) && $(c).data('mvcView'));
          if (mvcChild) return mvcChild;
        }

        const directChild = Array.from(holder.children).find(c =>
          !c.closest('.width-measure') &&
          !isDropSlotNode(c) &&
          isVisible(c) &&
          !c.classList.contains('place_holder') &&
          !c.classList.contains('droppable__placeholder')
        );
        if (directChild) return directChild;
      }
      return el;
    }

    function promoteToInteractiveCard(el, targetClean, $) {
      if (isDropSlotNode(el)) {
        const unwrapped = unwrapDragFromSlot(el, $);
        if (unwrapped && unwrapped !== el) el = unwrapped;
      }

      let cur = el;
      let best = el;
      const isGoodDrag = (node) => !isDropSlotNode(node) && (
        node.classList.contains('drag_item') ||
        node.classList.contains('drag_element') ||
        node.classList.contains('gap_match_drag') ||
        node.classList.contains('ui-draggable') ||
        ($ && $(node).data('mvcView')) ||
        node.classList.contains('draggable') ||
        node.classList.contains('listbox__choice') ||
        node.tagName === 'BUTTON' ||
        node.getAttribute('role') === 'option' ||
        node.getAttribute('role') === 'button' ||
        node.hasAttribute('data-model-id') ||
        node.getAttribute('tabindex') === '0'
      );

      if (isGoodDrag(cur)) best = cur;

      for (let i = 0; i < 6 && cur && cur.parentElement; i++) {
        const parent = cur.parentElement;
        if (isDropSlotNode(parent)) break;
        if (cleanStr(parent.innerText || parent.textContent || '') !== targetClean) break;
        cur = parent;
        if (isGoodDrag(cur)) best = cur;
      }
      return best;
    }

    function findVisibleWordCard(doc, parentDoc, targetWord, dropTargets, gtId, $) {
      const targetClean = cleanStr(targetWord);
      if (!targetClean) return null;

      const searchRoots = [doc, (parentDoc && parentDoc !== doc) ? parentDoc : null].filter(Boolean);
      const isInsideGap = (el) => !!el.closest('.gap_match_gap_view') || dropTargets.some(t => t === el || t.contains(el));

      for (const root of searchRoots) {
        // 1. Ưu tiên cao nhất: thẻ drag thật (.drag_item, .ui-draggable, button.drag_element) nằm ngoài .width-measure và ngoài ô trống
        const directButtons = Array.from(root.querySelectorAll('.drag_item, .ui-draggable, button.drag_element.gap_match_drag, .drag_holder .drag_element, button.drag_element, .drag_element')).filter(el =>
          !el.closest('.width-measure') &&
          !el.closest('#acw-widget') &&
          !isDropSlotNode(el) &&
          !isInsideGap(el) &&
          isVisible(el) &&
          cleanStr(el.innerText || el.textContent || '') === targetClean
        );
        if (directButtons.length > 0) {
          const dragEl = directButtons[0];
          return { dragEl, slotEl: dragEl.closest('.drop_item_zone, .gap_match_gap_text_view, .drop_area') };
        }

        // 2. Tìm theo slot (.drop_item_zone.has_drag_item, .gap_match_gap_text_view.has_drag) rồi tách thẻ drag bên trong
        const slots = Array.from(root.querySelectorAll('.drop_item_zone.has_drag_item, .gap_match_gap_text_view.has_drag, .gap_match_gap_text_view')).filter(el =>
          isVisible(el) &&
          !el.closest('#acw-widget') &&
          !isInsideGap(el) &&
          cleanStr(el.innerText || el.textContent || '') === targetClean
        );
        if (slots.length > 0) {
          const slotEl = slots[0];
          const innerDrag = unwrapDragFromSlot(slotEl, $);
          return { dragEl: innerDrag || slotEl, slotEl };
        }

        if (gtId) {
          const byId = Array.from(root.querySelectorAll(`[id="${gtId}"], [data-identifier="${gtId}"], [id*="${gtId}"]`))
            .find(el => !el.closest('.width-measure') && isVisible(el) && !el.closest('#acw-widget') && !isInsideGap(el));
          if (byId) {
            const dragEl = promoteToInteractiveCard(byId, targetClean, $);
            return { dragEl, slotEl: dragEl.closest('.gap_match_gap_text_view, .drop_area') };
          }
        }

        const allNodes = Array.from(root.querySelectorAll('button, li, div, span, a, p, label')).filter(el =>
          !el.closest('.width-measure') &&
          isVisible(el) &&
          !el.closest('#acw-widget') &&
          !isInsideGap(el) &&
          !el.classList.contains('ui-disabled') &&
          cleanStr(el.innerText || el.textContent || '') === targetClean
        );

        if (allNodes.length > 0) {
          const deepest = allNodes[allNodes.length - 1];
          const dragEl = promoteToInteractiveCard(deepest, targetClean, $);
          return { dragEl, slotEl: dragEl.closest('.gap_match_gap_text_view, .drop_area') };
        }
      }
      return null;
    }

    // 4. BỘ THẨM ĐỊNH HOÀN THÀNH CHUẨN XÁC
    function verifyScreenCompleteness(ctx, stepData) {
      const inter = getTrulyActiveInteraction(ctx);
      if (!inter || !stepData || !stepData.answers) {
        return { isComplete: false, filledCount: 0, totalNeeded: 0 };
      }

      const expectedAnswers = stepData.answers;
      if (expectedAnswers.length === 0) return { isComplete: false, filledCount: 0, totalNeeded: 0 };

      let filledCount = 0;

      if (stepData.type === 'drag_drop' || stepData.type === 'match' || stepData.dragPairs?.length > 0) {
        const dropTargets = findDropTargets(inter, ctx.doc, stepData.type === 'match');
        const totalNeeded = dropTargets.length > 0 ? Math.min(expectedAnswers.length, dropTargets.length) : expectedAnswers.length;

        dropTargets.forEach(dt => {
          const ph = dt.querySelector('.droppable__placeholder, .place_holder');
          if (ph && isVisible(ph)) return;

          const rawText = (dt.innerText || dt.textContent || dt.value || '').trim();
          const text = cleanStr(rawText);
          const hasDroppedChild = dt.querySelector('.drag_item, .drag_element, .drag_element_text, .listbox__choice, [data-model-id]') !== null;
          const isTargetFilled = dt.classList.contains('filled') || dt.classList.contains('has_drag') || dt.classList.contains('has_drag_item') || dt.classList.contains('ui-droppable-disabled');
          const matchesAns = expectedAnswers.some(ans => text.includes(cleanStr(ans)));

          if (rawText.includes('_') || rawText === '...' || text.length === 0) return;

          if (matchesAns || (hasDroppedChild && text.length > 1) || (isTargetFilled && text.length > 1)) {
            filledCount++;
          }
        });

        const isComplete = (totalNeeded > 0) && (filledCount >= totalNeeded);
        return { isComplete, filledCount, totalNeeded };
      }

      if (stepData.type === 'fill' || stepData.type === 'metadata_answer') {
        const textInputs = Array.from(inter.querySelectorAll('input[type="text"], input:not([type]), [contenteditable="true"]'))
          .filter(inp => isVisible(inp) && !inp.closest('#acw-widget'));

        const totalNeeded = textInputs.length > 0 ? textInputs.length : expectedAnswers.length;

        textInputs.forEach((inp, idx) => {
          const rawVal = (inp.tagName === 'INPUT' ? inp.value : inp.innerText) || '';
          const val = cleanStr(rawVal);
          const targetExpected = cleanStr(expectedAnswers[idx] || expectedAnswers[0] || '');

          if (!rawVal || rawVal.includes('_') || val.length === 0) return;
          if (targetExpected.length > 1 && val.length <= 1) return;

          if (val === targetExpected || val.includes(targetExpected) || targetExpected.includes(val)) {
            filledCount++;
          } else if (val.length >= 3 && !rawVal.includes('_')) {
            filledCount++;
          }
        });

        const isComplete = (totalNeeded > 0) && (filledCount >= totalNeeded);
        return { isComplete, filledCount, totalNeeded };
      }

      if (stepData.type === 'dropdown') {
        const wrappers = Array.from(inter.querySelectorAll('.wrapper-dropdown'))
          .filter(w => isVisible(w) && !w.closest('#acw-widget'));

        const totalNeeded = wrappers.length > 0 ? wrappers.length : expectedAnswers.length;

        wrappers.forEach(w => {
          const label = (w.querySelector('.listbox__label, button, a')?.innerText || '').trim();
          if (label && !label.toLowerCase().includes('select') && !label.toLowerCase().includes('choose') && label !== '--') {
            filledCount++;
          }
        });

        const isComplete = (totalNeeded > 0) && (filledCount >= totalNeeded);
        return { isComplete, filledCount, totalNeeded };
      }

      if (stepData.type === 'radio' || stepData.type === 'checkbox') {
        const checked = inter.querySelectorAll('input[type="radio"]:checked, input[type="checkbox"]:checked, .choice.selected, .choice.active, .option.selected, .option.active, [aria-checked="true"]');
        const totalNeeded = Math.min(expectedAnswers.length, Math.max(1, checked.length));
        filledCount = checked.length;
        return { isComplete: (filledCount >= totalNeeded && filledCount > 0), filledCount, totalNeeded };
      }

      return { isComplete: false, filledCount: 0, totalNeeded: 0 };
    }

    function getScreenSignature(ctx, stepIdx, xmlKey, ansType, answers) {
      const parentDoc = ctx.parentDoc || document;
      const path = window.location.pathname || '';
      const title = (parentDoc.querySelector('h1, .activity-title')?.innerText || '').trim();
      const inter = getTrulyActiveInteraction(ctx);
      const targets = Array.from(inter.querySelectorAll('input, .gap_match_gap_view, .drop_area, .gap, .wrapper-dropdown'));
      const targetFp = targets.slice(0, 12).map(t => t.id || t.getAttribute('data-model-id') || t.className || t.name).join('_');
      const ansFp = (answers || []).join('_');

      return `${path}#${title}#step${stepIdx}#${xmlKey}#${ansType}#${targetFp}#${ansFp}`;
    }

    // 5. HAMMER.JS + AVALLAIN A5 POINTER / TAP / PAN / MVC ENGINE
    function makeRealmEvent(win, doc, type, x, y, buttons, pointerId = 1) {
      const isPointer = type.startsWith('pointer');
      const Ctor = isPointer ? (win.PointerEvent || window.PointerEvent) : (win.MouseEvent || window.MouseEvent);
      const opts = {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: win,
        detail: type === 'click' ? 1 : 0,
        screenX: x + (win.screenX || 0),
        screenY: y + (win.screenY || 0),
        clientX: x,
        clientY: y,
        button: 0,
        buttons: buttons
      };
      if (isPointer) {
        opts.pointerId = pointerId;
        opts.pointerType = 'mouse';
        opts.isPrimary = true;
        opts.width = 1;
        opts.height = 1;
        opts.pressure = buttons ? 0.5 : 0;
      }
      const ev = new Ctor(type, opts);
      try {
        Object.defineProperty(ev, 'pageX', { value: x + (win.pageXOffset || doc.documentElement.scrollLeft || 0) });
        Object.defineProperty(ev, 'pageY', { value: y + (win.pageYOffset || doc.documentElement.scrollTop || 0) });
      } catch(e) {}
      return ev;
    }

    async function dispatchHammerTap(win, doc, el) {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);

      try { el.dispatchEvent(makeRealmEvent(win, doc, 'pointerover', x, y, 0, 1)); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'mouseover', x, y, 0, 1)); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'pointerdown', x, y, 1, 1)); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'mousedown', x, y, 1, 1)); } catch(e) {}
      try { el.focus(); } catch(e) {}
      await sleep(45);
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'pointerup', x, y, 0, 1)); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'mouseup', x, y, 0, 1)); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'click', x, y, 0, 1)); } catch(e) {}
    }

    function dispatchRealisticClick(win, el) {
      if (!el) return;
      const doc = el.ownerDocument || win.document;
      const rect = el.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);

      try { el.dispatchEvent(makeRealmEvent(win, doc, 'pointerdown', x, y, 1, 1)); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'mousedown', x, y, 1, 1)); } catch(e) {}
      try { el.focus(); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'pointerup', x, y, 0, 1)); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'mouseup', x, y, 0, 1)); } catch(e) {}
      try { el.dispatchEvent(makeRealmEvent(win, doc, 'click', x, y, 0, 1)); } catch(e) {}
    }

    async function simulateHammerDragDrop(win, doc, dragEl, targetEl) {
      try { dragEl.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch(e) {}
      try { targetEl.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch(e) {}
      await sleep(50);

      const srcRect = dragEl.getBoundingClientRect();
      const dstRect = targetEl.getBoundingClientRect();

      const startX = Math.round(srcRect.left + srcRect.width / 2);
      const startY = Math.round(srcRect.top + srcRect.height / 2);
      const endX = Math.round(dstRect.left + dstRect.width / 2);
      const endY = Math.round(dstRect.top + dstRect.height / 2);

      try { dragEl.dispatchEvent(makeRealmEvent(win, doc, 'pointerdown', startX, startY, 1, 1)); } catch(e) {}
      try { dragEl.dispatchEvent(makeRealmEvent(win, doc, 'mousedown', startX, startY, 1, 1)); } catch(e) {}
      await sleep(70);

      const steps = 8;
      for (let step = 1; step <= steps; step++) {
        const curX = Math.round(startX + (endX - startX) * (step / steps));
        const curY = Math.round(startY + (endY - startY) * (step / steps));
        try { dragEl.dispatchEvent(makeRealmEvent(win, doc, 'pointermove', curX, curY, 1, 1)); } catch(e) {}
        try { dragEl.dispatchEvent(makeRealmEvent(win, doc, 'mousemove', curX, curY, 1, 1)); } catch(e) {}
        await sleep(30);
      }

      try { targetEl.dispatchEvent(makeRealmEvent(win, doc, 'pointermove', endX, endY, 1, 1)); } catch(e) {}
      try { targetEl.dispatchEvent(makeRealmEvent(win, doc, 'mousemove', endX, endY, 1, 1)); } catch(e) {}
      await sleep(50);

      try { targetEl.dispatchEvent(makeRealmEvent(win, doc, 'pointerup', endX, endY, 0, 1)); } catch(e) {}
      try { targetEl.dispatchEvent(makeRealmEvent(win, doc, 'mouseup', endX, endY, 0, 1)); } catch(e) {}
    }

    async function executeGapDrop(win, doc, dragInfo, targetEl, targetWord, logFn) {
      const dragEl = dragInfo?.dragEl;
      if (!dragEl || !targetEl) return false;

      const cleanWord = cleanStr(targetWord);
      const dropContainer = targetEl.closest('.gap_match_gap_view, .drop_item_zone, .drop_area, .ui-droppable') || targetEl;
      const innerDropHolder = dropContainer.querySelector('.droppable, .drag_holder') || dropContainer;

      const isAvallainAccepted = () => {
        const ph = dropContainer.querySelector('.droppable__placeholder, .place_holder');
        if (ph && isVisible(ph)) return false;
        const text = cleanStr(dropContainer.innerText || dropContainer.textContent || dropContainer.value || '');
        const isTargetFilled = dropContainer.classList.contains('filled') || dropContainer.classList.contains('has_drag') || dropContainer.classList.contains('has_drag_item') || dropContainer.classList.contains('ui-droppable-disabled');
        return (cleanWord && text.includes(cleanWord)) || isTargetFilled;
      };

      if (isAvallainAccepted()) return true;

      try { dragEl.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch(e) {}
      try { dropContainer.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch(e) {}
      await sleep(40);

      // STAGE 1: HAMMER.JS TAP-TO-PLACE
      try {
        await dispatchHammerTap(win, doc, dragEl);
        await sleep(160);
        await dispatchHammerTap(win, doc, dropContainer);
        await sleep(220);
        if (isAvallainAccepted()) {
          logFn?.(`Điền "${targetWord}" (Tap-to-Place)`, 'ok');
          return true;
        }
      } catch(e) {}

      // STAGE 2: HAMMER.JS PAN/DRAG
      try {
        await simulateHammerDragDrop(win, doc, dragEl, innerDropHolder);
        await sleep(250);
        if (isAvallainAccepted()) {
          logFn?.(`Điền "${targetWord}" (Hammer Drag)`, 'ok');
          return true;
        }
      } catch(e) {}

      // STAGE 3: REVERSE HAMMER TAP
      try {
        await dispatchHammerTap(win, doc, dropContainer);
        await sleep(160);
        await dispatchHammerTap(win, doc, dragEl);
        await sleep(220);
        if (isAvallainAccepted()) {
          logFn?.(`Điền "${targetWord}" (Reverse Tap)`, 'ok');
          return true;
        }
      } catch(e) {}

      // STAGE 4: AVALLAIN MVC VIEW DIRECT
      const $ = win.jQuery || win.$ || (doc.defaultView && doc.defaultView.jQuery) || (win.parent && win.parent.jQuery) || window.jQuery || window.$;
      if ($) {
        try {
          const gapView = $(dropContainer).data('mvcView') || $(targetEl).data('mvcView');
          const dragView = $(dragEl).data('mvcView');

          if (gapView && dragView) {
            if (typeof gapView.updateToThisDrag === 'function') {
              try {
                gapView.updateToThisDrag(dragView);
                if (typeof gapView.setAnswerInput === 'function') gapView.setAnswerInput();
                await sleep(200);
                if (isAvallainAccepted()) {
                  logFn?.(`Điền "${targetWord}" (MVC Direct)`, 'ok');
                  return true;
                }
              } catch(e) {}
            }

            if (dragView.model && gapView.model) {
              try {
                if (typeof gapView.setAnswer === 'function') gapView.setAnswer(dragView.model);
                if (typeof gapView.setAnswerInput === 'function') gapView.setAnswerInput();
                await sleep(200);
                if (isAvallainAccepted()) {
                  logFn?.(`Điền "${targetWord}" (MVC Model)`, 'ok');
                  return true;
                }
              } catch(e) {}
            }
          }

          try {
            dragEl.click();
            await sleep(150);
            dropContainer.click();
            await sleep(200);
            if (isAvallainAccepted()) {
              logFn?.(`Điền "${targetWord}" (Native Click)`, 'ok');
              return true;
            }
          } catch(e) {}

          // STAGE 4B: JQUERY UI DROPPABLE DIRECT (cho dạng ui-droppable / ui-draggable như Categorize)
          try {
            const findDrop = (el) => {
              const list = [el, ...Array.from(el.querySelectorAll('*')), el.parentElement, el.closest('.ui-droppable'), el.closest('.drop_item_zone'), el.closest('.drop_area')].filter(Boolean);
              for (const item of list) {
                const $item = $(item);
                const inst = $item.data('ui-droppable') || $item.data('uiDroppable') || $item.data('droppable');
                if (inst) return { inst, el: item };
              }
              return null;
            };
            const findDrag = (el) => {
              const list = [el, ...Array.from(el.querySelectorAll('*')), el.parentElement, el.closest('.ui-draggable'), el.closest('.drag_item'), el.closest('.drag_element')].filter(Boolean);
              for (const item of list) {
                const $item = $(item);
                const inst = $item.data('ui-draggable') || $item.data('uiDraggable') || $item.data('draggable');
                if (inst) return { inst, el: item };
              }
              return null;
            };

            const dropInfo = findDrop(dropContainer);
            const dragUiInfo = findDrag(dragEl);
            if (dropInfo && dropInfo.inst) {
              const dropEl = dropInfo.el;
              const theDragEl = dragUiInfo ? dragUiInfo.el : dragEl;
              const $drag = $(theDragEl);
              const $drop = $(dropEl);
              const fakeEvt = $.Event ? $.Event('drop', { target: dropEl, currentTarget: dropEl }) : { target: dropEl, currentTarget: dropEl, type: 'drop', preventDefault() {}, stopPropagation() {} };
              const fakeUi = {
                draggable: $drag,
                helper: $drag,
                position: $drag.position ? $drag.position() : { top: 0, left: 0 },
                offset: $drag.offset ? $drag.offset() : { top: 0, left: 0 }
              };
              if (dropInfo.inst.options && typeof dropInfo.inst.options.drop === 'function') {
                dropInfo.inst.options.drop.call(dropEl, fakeEvt, fakeUi);
              }
              if (typeof dropInfo.inst._drop === 'function') {
                dropInfo.inst._drop(fakeEvt);
              }
              $drop.trigger('drop', [fakeUi]);
              $drag.trigger('dragstop');
              await sleep(220);
              if (isAvallainAccepted()) {
                logFn?.(`Điền "${targetWord}" (jQuery UI Drop)`, 'ok');
                return true;
              }
            }
          } catch(e) {}
        } catch(e) {}
      }

      // STAGE 5: WAI-ARIA KEYBOARD
      try {
        const KEvent = win.KeyboardEvent || window.KeyboardEvent;
        dragEl.focus();
        await sleep(40);
        dragEl.dispatchEvent(new KEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        dragEl.dispatchEvent(new KEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        await sleep(150);
        dropContainer.focus();
        await sleep(40);
        dropContainer.dispatchEvent(new KEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        dropContainer.dispatchEvent(new KEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        await sleep(200);
        if (isAvallainAccepted()) {
          logFn?.(`Điền "${targetWord}" (Keyboard)`, 'ok');
          return true;
        }
      } catch(e) {}

      logFn?.(`Chưa nhận "${targetWord}" (${dragEl.tagName}.${dragEl.className})`, 'warn');
      return false;
    }

    // MULTI-LAYER TEXT FILL ENGINE
    async function fillTextInput(win, doc, input, text) {
      if (!input || text == null) return;
      try { win.focus(); } catch(e) {}
      input.focus();
      try { input.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch(e) {}
      await sleep(30);

      try {
        input.select?.();
        if (doc.getSelection && input.tagName !== 'INPUT') {
          const range = doc.createRange();
          range.selectNodeContents(input);
          const sel = doc.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } catch(e) {}

      try {
        const proto = input.ownerDocument.defaultView?.HTMLInputElement?.prototype || win.HTMLInputElement?.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(input, '');
        else input.value = '';
      } catch(e) { input.value = ''; }

      try {
        const proto = input.ownerDocument.defaultView?.HTMLInputElement?.prototype || win.HTMLInputElement?.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(input, text);
        else input.value = text;
      } catch(e) { input.value = text; }

      try {
        if (input._valueTracker) input._valueTracker.setValue('');
      } catch(e) {}

      try {
        doc.execCommand?.('selectAll', false, null);
        doc.execCommand?.('insertText', false, text);
      } catch(e) {}

      if (input.tagName !== 'INPUT' && input.tagName !== 'TEXTAREA') {
        input.innerText = text;
        input.textContent = text;
      }

      try {
        input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
      } catch(e) {}

      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));

      const lastChar = text.slice(-1) || 'a';
      const code = lastChar.charCodeAt(0);
      const kOpts = { key: lastChar, code: 'Key' + lastChar.toUpperCase(), keyCode: code, which: code, charCode: code, bubbles: true, cancelable: true };
      try { input.dispatchEvent(new KeyboardEvent('keydown', kOpts)); } catch(e) {}
      try { input.dispatchEvent(new KeyboardEvent('keypress', kOpts)); } catch(e) {}
      try { input.dispatchEvent(new KeyboardEvent('keyup', kOpts)); } catch(e) {}

      input.dispatchEvent(new Event('change', { bubbles: true }));

      const jq = (input.ownerDocument.defaultView && (input.ownerDocument.defaultView.jQuery || input.ownerDocument.defaultView.$)) || win.jQuery || win.$;
      if (jq) {
        try { jq(input).val(text).trigger('input').trigger('change').trigger('keyup'); } catch(e) {}
      }

      await sleep(40);
      input.dispatchEvent(new Event('blur', { bubbles: true }));
    }

    // 6. GIẢI STEP TỔNG QUÁT
    async function solveStep(ctx, stepData, logFn) {
      const doc = ctx.doc;
      const win = ctx.win;
      const parentDoc = ctx.parentDoc || document;
      const inter = getTrulyActiveInteraction(ctx);
      const answers = stepData.answers || [];
      const $ = win.jQuery || win.$ || (doc.defaultView && doc.defaultView.jQuery);
      let filledCount = 0;

      // 6.1 GAP MATCH & MATCH / CATEGORY DRAG-DROP
      if (stepData.type === 'drag_drop' || stepData.type === 'match' || stepData.dragPairs?.length > 0) {
        const isMatch = stepData.type === 'match';
        const dropTargets = findDropTargets(inter, doc, isMatch);
        const pairsToSolve = stepData.dragPairs && stepData.dragPairs.length > 0 ? stepData.dragPairs : answers.map((a, i) => ({ text: a, idx: i }));
        const usedTargets = new Set();

        for (let i = 0; i < pairsToSolve.length; i++) {
          const item = pairsToSolve[i];
          const targetWord = item.text;

          let targetEl = null;
          if (isMatch) {
            targetEl = pickTargetForCategory(dropTargets, item.category || '', usedTargets);
          } else {
            if (item.gapId) {
              const byIdSel = `[id="${item.gapId}"], [data-identifier="${item.gapId}"], [id*="${item.gapId}"]`;
              const rawTarget = Array.from(inter.querySelectorAll(byIdSel)).find(isVisible) ||
                                Array.from(doc.querySelectorAll(byIdSel)).find(isVisible);
              if (rawTarget) {
                targetEl = rawTarget.closest('.gap_match_gap_view') || rawTarget;
              }
            }
            if (!targetEl) targetEl = dropTargets[i] || dropTargets[0];
          }

          let dragInfo = findVisibleWordCard(doc, parentDoc, targetWord, dropTargets, item.gtId, $);

          if (!dragInfo && targetEl) {
            await dispatchHammerTap(win, doc, targetEl);
            await sleep(180);
            dragInfo = findVisibleWordCard(doc, parentDoc, targetWord, dropTargets, item.gtId, $);
          }

          if (!targetEl || !dragInfo || !dragInfo.dragEl) {
            logFn?.(`Không tìm thấy ${!targetEl ? 'ô trống' : ''} ${(!dragInfo || !dragInfo.dragEl) ? 'thẻ "' + targetWord + '"' : ''}`.trim(), 'warn');
            continue;
          }

          const ok = await executeGapDrop(win, doc, dragInfo, targetEl, targetWord, logFn);
          if (ok) {
            filledCount++;
            usedTargets.add(targetEl);
          }
          await sleep(150);
        }

        if (filledCount > 0) return true;
      }

      // 6.2 TEXT INPUTS
      const allInputs = Array.from(inter.querySelectorAll('input[type="text"], input:not([type]), [contenteditable="true"]'))
        .filter(inp => !inp.closest('#acw-widget'));
      const textInputs = allInputs.filter(inp => isVisible(inp) || allInputs.length <= 4);

      if (textInputs.length > 0 && answers.length > 0) {
        for (let i = 0; i < textInputs.length; i++) {
          const inp = textInputs[i];
          const val = answers[i] || answers[0];
          if (inp && val) {
            inp.disabled = false;
            inp.readOnly = false;
            if (inp.tagName === 'INPUT') {
              await fillTextInput(win, doc, inp, val);
            } else {
              dispatchRealisticClick(win, inp);
              inp.innerText = val;
              inp.dispatchEvent(new Event('input', { bubbles: true }));
              inp.dispatchEvent(new Event('blur', { bubbles: true }));
            }
            filledCount++;
            await sleep(100);
          }
        }
        try { win.focus(); } catch(e) {}
        if (filledCount > 0) return true;
      }

      // 6.3 DROPDOWNS
      const wrappers = Array.from(inter.querySelectorAll('.wrapper-dropdown')).filter(w => !w.closest('#acw-widget'));
      if (wrappers.length > 0 && answers.length > 0) {
        for (let idx = 0; idx < wrappers.length; idx++) {
          const w = wrappers[idx];
          const val = answers[idx];
          if (!w || !val) continue;

          dispatchRealisticClick(win, w);
          await sleep(150);

          const opts = Array.from(w.querySelectorAll('li, .dropdown-item, a, option, [role="option"]'));
          const target = opts.find(o => cleanStr(o.innerText || o.textContent) === cleanStr(val)) ||
                         opts.find(o => cleanStr(o.innerText || o.textContent).includes(cleanStr(val)));

          if (target) {
            dispatchRealisticClick(win, target);
            filledCount++;
          }
          await sleep(100);
        }
        if (filledCount > 0) return true;
      }

      // 6.4 RADIO / CHECKBOX
      const choiceOptions = Array.from(inter.querySelectorAll('.choice, .option, label, [role="radio"], [role="checkbox"], [data-identifier*="choice"]')).filter(o => !o.closest('#acw-widget'));
      if (choiceOptions.length > 0 && answers.length > 0) {
        for (const ans of answers) {
          const cleanAns = cleanStr(ans);
          const opt = choiceOptions.find(o => cleanStr(o.innerText || o.textContent) === cleanAns) ||
                      choiceOptions.find(o => cleanStr(o.innerText || o.textContent).includes(cleanAns));
          if (opt) {
            dispatchRealisticClick(win, opt);
            filledCount++;
            await sleep(100);
          }
        }
        if (filledCount > 0) return true;
      }

      return filledCount > 0;
    }

    // 7. TÌM NÚT CHECK, NEXT VÀ NEXT ACTIVITY (QUÉT XUYÊN MỌI IFRAME)
    function collectAllAccessibleDocs(extraDocs = []) {
      const docs = [];
      const addDoc = (d) => {
        if (d && !docs.includes(d)) docs.push(d);
      };
      addDoc(document);
      extraDocs.forEach(addDoc);

      function walk(win) {
        try {
          const d = win.document;
          addDoc(d);
          const iframes = Array.from(d.querySelectorAll('iframe'));
          for (const f of iframes) {
            try {
              if (f.contentWindow && f.contentWindow.document) {
                walk(f.contentWindow);
              }
            } catch(e) {}
          }
        } catch(e) {}
      }
      walk(window);
      return docs;
    }

    function isButtonEnabled(el) {
      if (!el) return false;
      return !el.disabled &&
             !el.classList.contains('disabled') &&
             !el.classList.contains('ui-state-disabled') &&
             el.getAttribute('aria-disabled') !== 'true';
    }

    function findNextActivityButton(parentDoc, doc) {
      const docs = collectAllAccessibleDocs([parentDoc, doc]);
      const exactPhrases = [
        'next activity',
        'continue to next activity',
        'start next activity',
        'go to next activity',
        'next exercise'
      ];

      for (const d of docs) {
        const attrMatch = d.querySelector('[data-testid*="next-activity" i], [data-action="next-activity"], button[class*="next-activity" i], a[class*="next-activity" i]');
        if (attrMatch && !attrMatch.closest('#acw-widget') && isVisible(attrMatch) && isButtonEnabled(attrMatch)) {
          return attrMatch;
        }

        const candidates = Array.from(d.querySelectorAll('button, a, [role="button"]'));
        for (const el of candidates) {
          if (el.closest('#acw-widget') || !isVisible(el) || !isButtonEnabled(el)) continue;
          const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
          if (!txt || txt.length > 40) continue;
          if (exactPhrases.includes(txt) || txt.includes('next activity')) {
            return el;
          }
        }
      }
      return null;
    }

    function findCheckButton(parentDoc, doc) {
      const searchDocs = [doc, parentDoc, document].filter(Boolean);

      for (const d of searchDocs) {
        const selectors = [
          'a.green-btn',
          'button.green-btn',
          '.green-btn',
          '.check-btn',
          'button[class*="check"]',
          'a[class*="check"]',
          '#checkButton',
          '.main-action-button',
          '[data-action="check"]'
        ];
        for (const sel of selectors) {
          const el = d.querySelector(sel);
          if (el && !el.closest('#acw-widget') && isVisible(el)) return el;
        }

        const allBtns = Array.from(d.querySelectorAll('button, a, span[role="button"], div[role="button"]'));
        const textMatch = allBtns.find(el => {
          if (el.closest('#acw-widget')) return false;
          const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
          return (txt === 'check' || txt === 'check answer' || txt === 'check answers' || txt === 'next') && isVisible(el);
        });
        if (textMatch) return textMatch;
      }
      return null;
    }

    function tryClickCheck(parentDoc, doc) {
      const checkBtn = findCheckButton(parentDoc, doc);
      if (!checkBtn) return false;
      if (isButtonEnabled(checkBtn)) {
        checkBtn.click();
        return true;
      }
      return false;
    }

    // TÌM CONTEXT IFRAME ĐỆ QUY
    function getContext() {
      if (window.ajaxData && Object.keys(window.ajaxData).some(k => k.toLowerCase().endsWith('.xml'))) {
        const parentDoc = (window.parent && window.parent !== window) ? window.parent.document : document;
        return { win: window, doc: document, parentDoc, source: 'current_window' };
      }

      function searchIframes(currentWin) {
        try {
          const currentDoc = currentWin.document;
          const iframes = Array.from(currentDoc.querySelectorAll('iframe'));
          for (const f of iframes) {
            try {
              const win = f.contentWindow;
              const doc = f.contentDocument || (win ? win.document : null);
              if (!win || !doc) continue;

              if (win.ajaxData && Object.keys(win.ajaxData).some(k => k.toLowerCase().endsWith('.xml'))) {
                return { iframe: f, win, doc, parentDoc: document, source: 'iframe_ajax' };
              }

              const nested = searchIframes(win);
              if (nested) return nested;
            } catch(e) {}
          }
        } catch(e) {}
        return null;
      }

      const ajaxFound = searchIframes(window);
      if (ajaxFound) return ajaxFound;

      function searchDomIframes(currentWin) {
        try {
          const currentDoc = currentWin.document;
          const iframes = Array.from(currentDoc.querySelectorAll('iframe'));
          for (const f of iframes) {
            try {
              const win = f.contentWindow;
              const doc = f.contentDocument || (win ? win.document : null);
              if (!win || !doc) continue;

              if (doc.querySelector('.interaction, input, .gap_match_gap_view, .droppable__placeholder, .gap, .wrapper-dropdown, [id^="gap_"]')) {
                return { iframe: f, win, doc, parentDoc: document, source: 'iframe_dom' };
              }

              const nested = searchDomIframes(win);
              if (nested) return nested;
            } catch(e) {}
          }
        } catch(e) {}
        return null;
      }

      const domFound = searchDomIframes(window);
      if (domFound) return domFound;

      return { win: window, doc: document, parentDoc: document, source: 'fallback' };
    }

    // 8. GIAO DIỆN HUD HIỆN ĐẠI (GLASSMORPHISM + LUCIDE SVG ICONS)
    const hud = document.createElement('div');
    hud.id = 'acw-widget';
    hud.innerHTML = `
      <style>
        #acw-widget {
          position: fixed; top: 18px; left: 18px; z-index: 2147483647;
          width: 356px;
          background: rgba(15, 18, 28, 0.92);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          color: #e2e8f0;
          border: 1px solid rgba(148, 163, 184, 0.18);
          border-radius: 16px;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(139, 92, 246, 0.12) inset;
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 12.5px; user-select: none; line-height: 1.45;
          overflow: hidden;
          transition: width 0.2s ease, box-shadow 0.2s ease;
        }
        #acw-widget.minimized #acw-body { display: none; }
        #acw-widget * { box-sizing: border-box; }
        .acw-ico { display: inline-block; vertical-align: middle; flex-shrink: 0; }
        #acw-header {
          background: linear-gradient(180deg, rgba(30, 35, 54, 0.9), rgba(20, 24, 38, 0.85));
          padding: 11px 13px; cursor: move;
          display: flex; align-items: center; justify-content: space-between;
          border-bottom: 1px solid rgba(148, 163, 184, 0.12);
        }
        .acw-brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .acw-brand-icon {
          width: 26px; height: 26px; border-radius: 8px;
          background: linear-gradient(135deg, #7c3aed, #4f46e5);
          color: #fff; display: flex; align-items: center; justify-content: center;
          box-shadow: 0 4px 12px rgba(124, 58, 237, 0.4);
        }
        .acw-brand-text { display: flex; flex-direction: column; line-height: 1.15; }
        .acw-title { font-weight: 700; font-size: 12.5px; color: #f8fafc; letter-spacing: 0.2px; }
        .acw-sub {
          display: flex; align-items: center; gap: 5px;
          font-size: 10px; color: #94a3b8; margin-top: 2px;
        }
        .acw-dot {
          width: 6px; height: 6px; border-radius: 50%;
          background: #10b981; box-shadow: 0 0 8px #10b981;
          transition: background 0.2s, box-shadow 0.2s;
        }
        .acw-dot.paused { background: #f43f5e; box-shadow: 0 0 8px #f43f5e; }
        .acw-ver {
          background: rgba(139, 92, 246, 0.18); color: #c4b5fd;
          border: 1px solid rgba(139, 92, 246, 0.3);
          padding: 1px 5px; border-radius: 999px; font-size: 9.5px; font-weight: 600;
        }
        .acw-hdr-actions { display: flex; align-items: center; gap: 4px; }
        .acw-icon-btn {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.06);
          color: #cbd5e1; width: 26px; height: 26px;
          border-radius: 7px; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        .acw-icon-btn:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
        .acw-icon-btn.danger:hover { background: rgba(244, 63, 94, 0.2); color: #fda4af; border-color: rgba(244, 63, 94, 0.35); }
        #acw-body { padding: 12px 13px 13px; display: flex; flex-direction: column; gap: 10px; }

        .acw-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .acw-stat {
          background: rgba(255, 255, 255, 0.035);
          border: 1px solid rgba(148, 163, 184, 0.11);
          border-radius: 10px; padding: 8px 10px;
          display: flex; align-items: center; justify-content: space-between;
        }
        .acw-stat-left { display: flex; flex-direction: column; }
        .acw-stat-lbl { font-size: 10px; color: #94a3b8; font-weight: 500; text-transform: uppercase; letter-spacing: 0.4px; }
        .acw-stat-val { font-size: 18px; font-weight: 700; color: #f8fafc; font-variant-numeric: tabular-nums; margin-top: 1px; }
        .acw-stat-ico {
          width: 28px; height: 28px; border-radius: 8px;
          display: flex; align-items: center; justify-content: center;
        }
        .acw-stat-ico.purple { background: rgba(139, 92, 246, 0.15); color: #a78bfa; }
        .acw-stat-ico.emerald { background: rgba(16, 185, 129, 0.15); color: #34d399; }

        .acw-row {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
        }
        .acw-seg {
          display: flex; background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(148, 163, 184, 0.12);
          border-radius: 8px; padding: 2px; gap: 2px; flex: 1;
        }
        .acw-seg-btn {
          flex: 1; border: none; background: transparent; color: #94a3b8;
          font-size: 11px; font-weight: 600; padding: 4px 6px; border-radius: 6px;
          cursor: pointer; transition: 0.15s;
        }
        .acw-seg-btn:hover { color: #e2e8f0; }
        .acw-seg-btn.active {
          background: rgba(139, 92, 246, 0.25); color: #e9d5ff;
          box-shadow: 0 1px 4px rgba(0,0,0,0.25);
        }
        .acw-toggle-pill {
          display: inline-flex; align-items: center; gap: 5px;
          font-size: 11px; font-weight: 600; padding: 5px 8px; border-radius: 8px;
          border: 1px solid rgba(16, 185, 129, 0.35);
          background: rgba(16, 185, 129, 0.12); color: #6ee7b7;
          cursor: pointer; transition: 0.15s; white-space: nowrap;
        }
        .acw-toggle-pill.off {
          border-color: rgba(148, 163, 184, 0.18);
          background: rgba(255, 255, 255, 0.03); color: #64748b;
        }

        .acw-prog-header {
          display: flex; justify-content: space-between; font-size: 10.5px; color: #94a3b8; margin-bottom: 4px;
        }
        #acw-progress-wrap {
          height: 5px; background: rgba(255, 255, 255, 0.07);
          border-radius: 999px; overflow: hidden;
        }
        #acw-progress-bar {
          height: 100%; width: 0%;
          background: linear-gradient(90deg, #7c3aed, #38bdf8);
          border-radius: 999px; transition: width 0.35s ease;
        }

        #acw-status-box {
          display: flex; align-items: center; gap: 8px;
          background: rgba(255, 255, 255, 0.035);
          border: 1px solid rgba(148, 163, 184, 0.12);
          border-left: 3px solid #8b5cf6;
          border-radius: 8px; padding: 7px 10px;
          font-size: 11.5px; color: #cbd5e1; min-height: 32px;
        }
        #acw-status-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

        #acw-log-box {
          background: rgba(8, 10, 18, 0.72);
          border: 1px solid rgba(148, 163, 184, 0.1);
          border-radius: 9px; height: 92px; overflow-y: auto;
          font-family: "JetBrains Mono", Consolas, monospace;
          font-size: 10.5px; padding: 6px 8px; color: #94a3b8;
        }
        #acw-log-box::-webkit-scrollbar { width: 5px; }
        #acw-log-box::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, 0.25); border-radius: 999px; }
        .acw-log-line { display: flex; gap: 6px; padding: 1.5px 0; align-items: baseline; }
        .acw-log-time { color: #475569; flex-shrink: 0; }
        .acw-log-tag { font-weight: 700; font-size: 9.5px; padding: 0 4px; border-radius: 3px; flex-shrink: 0; }
        .acw-log-tag.info { background: rgba(56, 189, 248, 0.15); color: #38bdf8; }
        .acw-log-tag.ok { background: rgba(16, 185, 129, 0.16); color: #34d399; }
        .acw-log-tag.next { background: rgba(167, 139, 250, 0.18); color: #c4b5fd; }
        .acw-log-tag.warn { background: rgba(245, 158, 11, 0.16); color: #fbbf24; }
        .acw-log-tag.err { background: rgba(244, 63, 94, 0.16); color: #fb7185; }
        .acw-log-msg { color: #cbd5e1; word-break: break-word; }

        #acw-controls { display: grid; grid-template-columns: 1.4fr 1fr; gap: 8px; }
        .acw-action-btn {
          display: inline-flex; align-items: center; justify-content: center; gap: 6px;
          padding: 8px 10px; border: none; border-radius: 9px;
          font-weight: 600; cursor: pointer; font-size: 12px; transition: 0.15s;
        }
        #acw-btn-fill {
          background: linear-gradient(135deg, #10b981, #059669); color: #fff;
          box-shadow: 0 4px 14px rgba(16, 185, 129, 0.28);
        }
        #acw-btn-fill:hover { filter: brightness(1.08); }
        #acw-btn-check {
          background: rgba(56, 189, 248, 0.15); color: #7dd3fc;
          border: 1px solid rgba(56, 189, 248, 0.3);
        }
        #acw-btn-check:hover { background: rgba(56, 189, 248, 0.24); color: #fff; }
      </style>

      <div id="acw-header">
        <div class="acw-brand">
          <div class="acw-brand-icon">${icon('zap', 15)}</div>
          <div class="acw-brand-text">
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="acw-title">Cambridge Auto-Pilot</span>
              <span class="acw-ver">V18.3</span>
            </div>
            <div class="acw-sub">
              <span id="acw-dot" class="acw-dot"></span>
              <span id="acw-run-state">Active</span>
            </div>
          </div>
        </div>
        <div class="acw-hdr-actions">
          <button id="acw-btn-sound" class="acw-icon-btn" title="Bật / Tắt âm thanh">${icon('volume2', 13)}</button>
          <button id="acw-btn-min" class="acw-icon-btn" title="Thu gọn / Mở rộng">${icon('minimize', 13)}</button>
          <button id="acw-btn-pause" class="acw-icon-btn" title="Tạm dừng / Tiếp tục">${icon('pause', 13)}</button>
          <button id="acw-btn-close" class="acw-icon-btn danger" title="Đóng HUD">${icon('x', 14)}</button>
        </div>
      </div>

      <div id="acw-body">
        <div class="acw-stats">
          <div class="acw-stat">
            <div class="acw-stat-left">
              <span class="acw-stat-lbl">Bài xong</span>
              <span id="acw-tasks-done" class="acw-stat-val">0</span>
            </div>
            <div class="acw-stat-ico purple">${icon('layers', 15)}</div>
          </div>
          <div class="acw-stat">
            <div class="acw-stat-left">
              <span class="acw-stat-lbl">Câu đã điền</span>
              <span id="acw-questions-done" class="acw-stat-val">0</span>
            </div>
            <div class="acw-stat-ico emerald">${icon('checkCircle', 15)}</div>
          </div>
        </div>

        <div class="acw-row">
          <div class="acw-seg" id="acw-speed-seg">
            <button class="acw-seg-btn" data-speed="turbo">Turbo</button>
            <button class="acw-seg-btn active" data-speed="normal">Normal</button>
            <button class="acw-seg-btn" data-speed="human">Human</button>
          </div>
          <button id="acw-btn-autonext" class="acw-toggle-pill" title="Tự động bấm Next activity khi làm xong bài">
            ${icon('skipForward', 12)}
            <span>Auto Next</span>
          </button>
        </div>

        <div>
          <div class="acw-prog-header">
            <span>Tiến độ bài hiện tại</span>
            <span id="acw-prog-pct">0%</span>
          </div>
          <div id="acw-progress-wrap"><div id="acw-progress-bar"></div></div>
        </div>

        <div id="acw-status-box">
          <span id="acw-status-ico" style="color:#a78bfa; display:flex;">${icon('sparkles', 14)}</span>
          <span id="acw-status-text">Đang khởi tạo Auto-Pilot V18.3...</span>
        </div>

        <div id="acw-log-box"></div>

        <div id="acw-controls">
          <button id="acw-btn-fill" class="acw-action-btn">${icon('sparkles', 14)}<span>Tự điền câu này</span></button>
          <button id="acw-btn-check" class="acw-action-btn">${icon('check', 14)}<span>Check</span></button>
        </div>
      </div>
    `;
    document.body.appendChild(hud);

    // Draggable HUD
    let isDragging = false, startX, startY, origX, origY;
    const header = document.getElementById('acw-header');
    header.onmousedown = (e) => {
      if (e.target.closest('button')) return;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = hud.getBoundingClientRect();
      origX = rect.left;
      origY = rect.top;
      document.onmousemove = (ev) => {
        if (!isDragging) return;
        hud.style.left = Math.max(4, origX + ev.clientX - startX) + 'px';
        hud.style.top = Math.max(4, origY + ev.clientY - startY) + 'px';
      };
      document.onmouseup = () => { isDragging = false; document.onmousemove = null; document.onmouseup = null; };
    };

    const statusBox = document.getElementById('acw-status-box');
    const statusIco = document.getElementById('acw-status-ico');
    const statusText = document.getElementById('acw-status-text');
    const logBox = document.getElementById('acw-log-box');
    const progressBar = document.getElementById('acw-progress-bar');
    const progPct = document.getElementById('acw-prog-pct');
    const questionsVal = document.getElementById('acw-questions-done');
    const tasksVal = document.getElementById('acw-tasks-done');

    function log(msg, level = 'info') {
      const time = new Date().toTimeString().slice(0, 8);
      const tagMap = { info: 'INFO', ok: 'OK', next: 'NEXT', warn: 'WARN', err: 'ERR' };
      const line = document.createElement('div');
      line.className = 'acw-log-line';
      line.innerHTML = `<span class="acw-log-time">${time}</span><span class="acw-log-tag ${level}">${tagMap[level] || 'INFO'}</span><span class="acw-log-msg"></span>`;
      line.querySelector('.acw-log-msg').textContent = msg;
      logBox.appendChild(line);
      while (logBox.children.length > 60) logBox.removeChild(logBox.firstChild);
      logBox.scrollTop = logBox.scrollHeight;
    }

    function setStatus(html, color = '#a78bfa', icoName = 'sparkles') {
      statusText.innerHTML = html;
      statusBox.style.borderLeftColor = color;
      statusIco.style.color = color;
      statusIco.innerHTML = icon(icoName, 14);
    }

    document.getElementById('acw-btn-close').onclick = () => {
      window.__cambridgeSessionId = 0;
      hud.remove();
    };

    const btnSound = document.getElementById('acw-btn-sound');
    btnSound.onclick = () => {
      state.soundEnabled = !state.soundEnabled;
      btnSound.innerHTML = icon(state.soundEnabled ? 'volume2' : 'volumeX', 13);
    };

    const btnMin = document.getElementById('acw-btn-min');
    btnMin.onclick = () => {
      state.isMinimized = !state.isMinimized;
      hud.classList.toggle('minimized', state.isMinimized);
      btnMin.innerHTML = icon(state.isMinimized ? 'maximize' : 'minimize', 13);
    };

    const btnPause = document.getElementById('acw-btn-pause');
    const runStateEl = document.getElementById('acw-run-state');
    const dotEl = document.getElementById('acw-dot');
    btnPause.onclick = () => {
      state.isPaused = !state.isPaused;
      btnPause.innerHTML = icon(state.isPaused ? 'play' : 'pause', 13);
      runStateEl.textContent = state.isPaused ? 'Paused' : 'Active';
      dotEl.classList.toggle('paused', state.isPaused);
    };

    document.querySelectorAll('#acw-speed-seg .acw-seg-btn').forEach(btn => {
      btn.onclick = () => {
        state.speed = btn.dataset.speed;
        document.querySelectorAll('#acw-speed-seg .acw-seg-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        log(`Chuyển tốc độ: ${btn.textContent}`, 'info');
      };
    });

    const btnAutoNext = document.getElementById('acw-btn-autonext');
    btnAutoNext.onclick = () => {
      state.autoNextActivity = !state.autoNextActivity;
      btnAutoNext.classList.toggle('off', !state.autoNextActivity);
      log(`Auto Next Activity: ${state.autoNextActivity ? 'BẬT' : 'TẮT'}`, 'info');
    };

    document.getElementById('acw-btn-check').onclick = () => {
      const parentDoc = getContext()?.parentDoc || document;
      const doc = getContext()?.doc || document;
      const btn = findCheckButton(parentDoc, doc);
      if (btn) {
        btn.classList.remove('disabled', 'ui-state-disabled');
        btn.removeAttribute('aria-disabled');
        btn.disabled = false;
        btn.click();
        log('Bấm Check thủ công.', 'info');
      }
    };

    document.getElementById('acw-btn-fill').onclick = async () => {
      const ctx = getContext();
      if (!ctx) return;
      const ajax = ctx.win.ajaxData || {};
      const itemMatch = getDeterministicQtiForCurrentScreen(ctx, ajax);
      if (itemMatch && itemMatch.xml) {
        const cur = await parseQtiItem(itemMatch.xml, itemMatch.key);
        if (cur.licenseError) {
          setStatus(cur.licenseError, '#f43f5e', 'zap');
          log(cur.licenseError, 'err');
          return;
        }
        if (cur.answers.length > 0) {
          log(`Tự điền thủ công [${itemMatch.matchMethod}]: ${JSON.stringify(cur.answers)}`, 'info');
          await solveStep(ctx, cur, log);
        }
      }
    };

    // 9. VÒNG LẶP ĐIỀU KHIỂN CHÍNH (MASTER AUTO-LOOP + AUTO NEXT ACTIVITY)
    (async function loop() {
      let lastProcessedSignature = '';
      let lastActionTime = 0;
      let lastNextActivityTime = 0;
      let currentActivityPath = '';
      let waitCheckCount = 0;

      while (window.__cambridgeSessionId === currentSessionId) {
        try {
          if (state.isPaused) {
            await sleep(500);
            continue;
          }

          const ctx = getContext();
          const parentDoc = ctx?.parentDoc || document;
          const doc = ctx?.doc || document;

          // 0. ƯU TIÊN CAO NHẤT: TỰ TÌM NÚT "NEXT ACTIVITY" KHI KẾT THÚC BÀI
          if (state.autoNextActivity && (Date.now() - lastNextActivityTime > 3000)) {
            const nextActBtn = findNextActivityButton(parentDoc, doc);
            if (nextActBtn) {
              const btnWin = nextActBtn.ownerDocument?.defaultView || window;
              const btnDoc = nextActBtn.ownerDocument || document;
              setStatus('Hoàn thành bài! Đang chuyển sang bài tiếp theo...', '#a78bfa', 'skipForward');
              log('Phát hiện nút "Next activity" -> Chuyển bài tiếp theo!', 'next');
              state.tasksDone++;
              tasksVal.textContent = state.tasksDone;
              progressBar.style.width = '100%';
              progPct.textContent = '100%';
              playSuccessSound();

              lastNextActivityTime = Date.now();
              lastProcessedSignature = '';
              lastActionTime = 0;
              waitCheckCount = 0;

              try { nextActBtn.scrollIntoView({ block: 'center', inline: 'center' }); } catch(e) {}
              await dispatchHammerTap(btnWin, btnDoc, nextActBtn);
              try { nextActBtn.click(); } catch(e) {}
              await sleep(2200);
              continue;
            }
          }

          if (!ctx || !ctx.doc) {
            setStatus('Đang đợi khung bài tập tải...', '#f59e0b', 'loader');
            await sleep(800);
            continue;
          }

          const currentPath = window.location.pathname + window.location.hash;
          if (currentPath !== currentActivityPath) {
            currentActivityPath = currentPath;
            lastProcessedSignature = '';
            lastActionTime = 0;
            waitCheckCount = 0;
          }

          const ajaxData = ctx.win.ajaxData;
          if (!ajaxData) {
            setStatus('Đang đợi dữ liệu bài tập...', '#f59e0b', 'loader');
            await sleep(600);
            continue;
          }

          const itemMatch = getDeterministicQtiForCurrentScreen(ctx, ajaxData);
          if (!itemMatch || !itemMatch.xml) {
            setStatus('Đang định danh câu hỏi hiện tại...', '#f59e0b', 'loader');
            await sleep(500);
            continue;
          }

          const stepData = await parseQtiItem(itemMatch.xml, itemMatch.key);
          if (stepData.licenseError) {
            setStatus(stepData.licenseError, '#f43f5e', 'zap');
            log(stepData.licenseError, 'err');
            state.isPaused = true;
            btnPause.innerHTML = icon('play', 13);
            runStateEl.textContent = 'Paused';
            dotEl.classList.add('paused');
            await sleep(1500);
            continue;
          }

          const orderedKeys = getOrderedQtiKeys(ajaxData);
          const curIdx = orderedKeys.indexOf(itemMatch.key);
          if (curIdx >= 0 && orderedKeys.length > 0) {
            const pct = Math.round(((curIdx + 1) / orderedKeys.length) * 100);
            progressBar.style.width = pct + '%';
            progPct.textContent = pct + '%';
          }

          // 1. Kiểm tra nếu có nút Next -> Bấm ngay sang câu tiếp
          const checkOrNextBtn = findCheckButton(parentDoc, ctx.doc);
          if (checkOrNextBtn && isButtonEnabled(checkOrNextBtn)) {
            const btnText = (checkOrNextBtn.innerText || checkOrNextBtn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
            if (btnText === 'next') {
              log('Bấm "Next" sang câu tiếp theo.', 'next');
              lastProcessedSignature = '';
              lastActionTime = 0;
              waitCheckCount = 0;
              checkOrNextBtn.click();
              await sleep(1400);
              continue;
            }
          }

          // 2. Khóa định danh Signature đa chiều
          const activeStepIdx = getActiveStepIndex(ctx);
          const currentSig = getScreenSignature(ctx, activeStepIdx, itemMatch.key, stepData.type, stepData.answers);
          const completeness = verifyScreenCompleteness(ctx, stepData);
          const now = Date.now();

          // 3. Nếu câu hỏi đã điền đủ 100%
          if (completeness.isComplete) {
            const clicked = tryClickCheck(parentDoc, ctx.doc);
            if (clicked) {
              log('Xác nhận hợp lệ -> Bấm Check.', 'ok');
              lastProcessedSignature = currentSig;
              lastActionTime = now;
              waitCheckCount = 0;
              playSuccessSound();
              state.questionsAnswered++;
              questionsVal.textContent = state.questionsAnswered;
              await sleep(1400);
              continue;
            }

            waitCheckCount++;
            if (waitCheckCount >= 2) {
              const btn = findCheckButton(parentDoc, ctx.doc);
              if (btn) {
                btn.classList.remove('disabled', 'ui-state-disabled');
                btn.removeAttribute('aria-disabled');
                btn.disabled = false;
                btn.click();
                log('Kích hoạt Check sau khi thẩm định.', 'ok');
                lastProcessedSignature = currentSig;
                lastActionTime = now;
                waitCheckCount = 0;
                playSuccessSound();
                state.questionsAnswered++;
                questionsVal.textContent = state.questionsAnswered;
                await sleep(1400);
                continue;
              }
            }

            setStatus(`Đã điền đủ (${completeness.filledCount}/${completeness.totalNeeded}) — Chuẩn bị Check`, '#10b981', 'checkCircle');
            await sleep(800);
            continue;
          }

          // 4. Nếu câu hỏi CHƯA đầy đủ -> TỰ ĐỘNG ĐIỀN NGAY
          waitCheckCount = 0;
          const shouldFill = (lastProcessedSignature !== currentSig) || (now - lastActionTime > 1500);

          if (shouldFill && stepData && stepData.answers && stepData.answers.length > 0) {
            setStatus(`Khớp [${itemMatch.matchMethod}]: <b>${stepData.answers.join(', ')}</b>`, '#38bdf8', 'sparkles');
            log(`Điền ${stepData.answers.length} ô [${itemMatch.matchMethod}]: ${JSON.stringify(stepData.answers)}`, 'info');

            const ok = await solveStep(ctx, stepData, log);
            lastActionTime = Date.now();

            if (ok) {
              await sleep(300);
              const afterCompleteness = verifyScreenCompleteness(ctx, stepData);
              if (afterCompleteness.isComplete) {
                await sleep(300);
                if (tryClickCheck(parentDoc, ctx.doc)) {
                  log('Điền xong -> Tự động bấm Check.', 'ok');
                  lastProcessedSignature = currentSig;
                  playSuccessSound();
                  state.questionsAnswered++;
                  questionsVal.textContent = state.questionsAnswered;
                }
              }
            }
          }

          await sleep(500);
        } catch(loopErr) {
          console.error('[AGENT-WITH-CAM] Lỗi vòng lặp:', loopErr);
          log(`Lỗi: ${loopErr?.message || loopErr}`, 'err');
          await sleep(1000);
        }
      }
    })();
  }

  function showDisclaimerThenStart() {
    try {
      if (sessionStorage.getItem('acw_disclaimer_accepted') === '1') {
        return startCambridgeAgent();
      }
    } catch (e) {}

    const oldModal = document.getElementById('acw-disclaimer-overlay');
    if (oldModal) oldModal.remove();

    const overlay = document.createElement('div');
    overlay.id = 'acw-disclaimer-overlay';
    overlay.innerHTML = `
      <style>
        #acw-disclaimer-overlay {
          position: fixed; inset: 0; z-index: 2147483647;
          background: rgba(8, 10, 18, 0.72);
          backdrop-filter: blur(8px);
          display: flex; align-items: center; justify-content: center;
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        #acw-disclaimer-box {
          width: 400px; max-width: calc(100vw - 32px);
          background: rgba(15, 18, 28, 0.96);
          border: 1px solid rgba(245, 158, 11, 0.35);
          border-radius: 16px; padding: 20px; color: #e2e8f0;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
        }
        .acw-d-hdr { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
        .acw-d-ico {
          width: 34px; height: 34px; border-radius: 10px;
          background: rgba(245, 158, 11, 0.16); color: #fbbf24;
          display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        }
        .acw-d-title { font-size: 15px; font-weight: 700; color: #f8fafc; }
        .acw-d-body { font-size: 13px; color: #cbd5e1; line-height: 1.6; margin-bottom: 16px; }
        .acw-d-body b { color: #fde68a; }
        .acw-d-actions { display: flex; gap: 10px; justify-content: flex-end; }
        .acw-d-btn {
          padding: 9px 14px; border-radius: 9px; font-size: 12.5px; font-weight: 600;
          cursor: pointer; border: none; transition: 0.15s;
        }
        .acw-d-cancel {
          background: rgba(148, 163, 184, 0.14); color: #cbd5e1;
          border: 1px solid rgba(148, 163, 184, 0.2);
        }
        .acw-d-cancel:hover { background: rgba(148, 163, 184, 0.24); color: #fff; }
        .acw-d-ok {
          background: linear-gradient(135deg, #7c3aed, #4f46e5); color: #fff;
        }
        .acw-d-ok:hover { filter: brightness(1.08); }
      </style>
      <div id="acw-disclaimer-box">
        <div class="acw-d-hdr">
          <div class="acw-d-ico">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          </div>
          <div class="acw-d-title">Cảnh báo trước khi sử dụng</div>
        </div>
        <div class="acw-d-body">
          Công cụ này chỉ nên dùng để <b>tham khảo và đối chiếu đáp án</b> khi bạn gặp câu khó hoặc muốn kiểm tra lại bài.<br/><br/>
          <b>Không nên lạm dụng</b> tự động làm toàn bộ bài tập — hãy ưu tiên tự đọc, tự suy nghĩ và tự làm bài để thực sự tiến bộ tiếng Anh. Bạn tự chịu trách nhiệm với việc sử dụng công cụ này.
        </div>
        <div class="acw-d-actions">
          <button id="acw-d-cancel" class="acw-d-btn acw-d-cancel">Để tôi tự làm</button>
          <button id="acw-d-ok" class="acw-d-btn acw-d-ok">Tôi đã hiểu, mở tool</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    document.getElementById('acw-d-cancel').onclick = () => {
      overlay.remove();
    };
    document.getElementById('acw-d-ok').onclick = () => {
      try { sessionStorage.setItem('acw_disclaimer_accepted', '1'); } catch (e) {}
      overlay.remove();
      startCambridgeAgent();
    };
  }

  window.initCambridgeAgent = startCambridgeAgent;
  showDisclaimerThenStart();
})();
