(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const header = byId('appbar');
  const wizard = byId('wizard');
  const progress = byId('progress');
  const layers = byId('layerPanel');
  const preview = byId('atlasPreview');
  const previewSheet = preview.querySelector('.atlas-preview-sheet');
  const previewCanvas = byId('atlasPreviewCanvas');
  const overflow = header.querySelector('.atlas-overflow');
  const mapTools = new Set(['measure', 'marker', 'route', 'hover', 'info']);
  const legend = document.querySelector('.legend-wrap');
  layers.append(legend);

  let mode = '';
  let hasImportPreview = false;

  function drawPreview(source, caption) {
    previewSheet.hidden = !source;
    if (source) {
      previewCanvas.width = source.width;
      previewCanvas.height = source.height;
      previewCanvas.getContext('2d').drawImage(source, 0, 0);
      byId('atlasPreviewCaption').textContent = caption;
    }
  }

  function syncPreview() {
    if (mode === 'generate' && !byId('terrainPreviewWrap').hidden) drawPreview(byId('terrainPreview'), '生成地形预览');
    else if ((mode !== 'create' && mode !== 'generate') || !hasImportPreview) drawPreview(null, '');
  }

  function syncWizardHint() {
    if (mode !== 'create') {
      delete preview.dataset.source;
      return;
    }
    const source = wizard.dataset.source;
    preview.dataset.source = source;
    const hints = {
      blank: '空白海洋 · 进入编辑后开始绘制',
      upload: '导入预览 · 上传地图后显示地形',
      procedural: '地形预览 · 生成自然地图时显示',
      choice: '选择一种方式创建地图',
    };
    byId('atlasPreviewHint').textContent = hints[source] ?? hints.choice;
  }

  function sync() {
    const app = window.app;
    const next = !progress.hidden ? 'generate' : !wizard.hidden ? 'create' :
      document.body.classList.contains('ed-on') ? 'edit' : !byId('home').hidden || !app?.data ? 'library' : 'view';
    const globeOpen = !byId('globeWrap').hidden;
    if (mode !== next) {
      if (next === 'create') hasImportPreview = false;
      mode = next;
      document.body.dataset.atlasMode = mode;
      if (mode === 'view' && layers.hidden && app?.data) byId('layerBtn').click();
      byId('atlasPreviewHint').textContent = mode === 'generate' ? '正在生成自然地图' :
        mode === 'library' ? '新建地图，或继续编辑已保存的世界' : '选择一种方式创建地图';
      syncPreview();
    }
    preview.hidden = mode === 'edit' || mode === 'view' || (mode === 'generate' && !!app?.data && previewSheet.hidden);
    syncWizardHint();
    const library = header.querySelector('[data-atlas-action=library]');
    library.textContent = mode === 'library' && app?.data ? '返回地图' : '我的世界';
    library.disabled = mode === 'edit' || mode === 'generate';
    const globe = header.querySelector('[data-atlas-action=globe]');
    globe.hidden = mode !== 'view';
    globe.textContent = globeOpen ? '平面地图' : '地球仪';
    globe.setAttribute('aria-pressed', String(globeOpen));
    header.querySelector('[data-atlas-action=edit]').hidden = mode !== 'view' || globeOpen;
    header.querySelector('[data-atlas-action=save]').hidden = mode !== 'view' && mode !== 'edit';
    overflow.hidden = mode !== 'view' || globeOpen;
    if (overflow.hidden) overflow.open = false;
    const title = mode === 'edit' ? byId('stName')?.value : mode === 'view' ? byId('worldName').textContent : '';
    const text = title || ({create:'创建世界', generate:'生成地图', edit:'编辑地形', library:'地图工作区', view:'自然地图'})[mode];
    if (byId('atlasTitle').textContent !== text) byId('atlasTitle').textContent = text;
    const details = mode === 'view' && app?.data ? `${app.data.W.toLocaleString()} × ${app.data.H.toLocaleString()}` : '';
    if (byId('atlasDetails').textContent !== details) byId('atlasDetails').textContent = details;
  }

  header.addEventListener('click', event => {
    const action = event.target.closest('[data-atlas-action]')?.dataset.atlasAction;
    if (action === 'back' && !window.Wizard.returnToSources()) window.parent.postMessage({type:'atelier:back'}, location.origin);
    if (action === 'library') {
      if (mode === 'library' && window.app?.data) window.Home.hide();
      else {
        if (!wizard.hidden) window.Wizard.close();
        document.querySelector('#menu [data-act=home]').click();
      }
    }
    if (action === 'globe') document.querySelector('#rail [data-tool=globe]').click();
    if (action === 'edit') document.querySelector('#rail [data-tool=edit]').click();
    if (action === 'save') document.querySelector(mode === 'edit' ? '#edBar [data-act=save]' : '#menu [data-act=export]')?.click();
    if (mapTools.has(action)) document.querySelector(`#rail [data-tool=${action}]`).click();
    if (action === 'png') document.querySelector('#menu [data-act=png]').click();
    if (action) overflow.open = false;
  });

  wizard.addEventListener('click', event => {
    if (event.target.closest('[data-map-remove], [data-world-source], #wizClose')) {
      hasImportPreview = false;
      syncPreview();
    }
  }, true);
  window.addEventListener('atelier:preview', () => {
    const imported = mode === 'create' && wizard.querySelector('[data-map-preview]');
    if (imported) {
      drawPreview(imported, '导入地形预览');
      hasImportPreview = true;
    } else syncPreview();
    sync();
  });
  document.addEventListener('input', event => { if (event.target.id === 'stName') sync(); });
  const observer = new MutationObserver(sync);
  for (const element of [wizard, progress, byId('home'), byId('globeWrap')]) {
    observer.observe(element, {attributes:true, attributeFilter:['hidden']});
  }
  observer.observe(document.body, {attributes:true, attributeFilter:['class']});
  observer.observe(byId('worldName'), {childList:true});
  new MutationObserver(syncWizardHint).observe(byId('wizBody'), {childList:true});
  sync();
})();
