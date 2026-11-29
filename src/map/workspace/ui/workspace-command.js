(() => {
  const prefix = 'worldweave:map-catalog:';
  function read(key) {
    if (!key) return {};
    try { return JSON.parse(localStorage.getItem(prefix + key) || '{}') || {}; }
    catch { return {}; }
  }
  function annotate(key, value, inheritedKey) {
    try {
      const meta = {...read(inheritedKey), ...read(key), ...value};
      localStorage.setItem(prefix + key, JSON.stringify(meta));
    } catch { /* Catalogue storage remains usable when browser preferences cannot be written. */ }
  }
  function remove(key) {
    try { localStorage.removeItem(prefix + key); } catch { /* Optional metadata. */ }
  }
  function project(record, available) {
    const meta = read(record.key);
    const dimensions = typeof record.summary === 'string' && record.summary.match(/(\d+)\s*×\s*(\d+)\s*$/);
    return {
      key:record.key, name:record.name, created:record.created, updated:record.updated,
      visited:meta.visited, description:meta.description,
      seed:Number.isInteger(record.state?.seed) ? record.state.seed : undefined,
      source:meta.source || (record.state?.creation ? 'edited' : record.state?.terrainInput ? 'upload' : record.state ? 'procedural' : undefined),
      dimensions:dimensions ? dimensions.slice(1).map(Number) : undefined,
      thumb:record.thumb, available
    };
  }
  function install(actions) {
    const send = packet => window.parent.postMessage(packet, location.origin);
    window.addEventListener('message', async event => {
      if (window.parent === window || event.source !== window.parent || event.origin !== location.origin) return;
      const command = event.data;
      if (!command || !Number.isSafeInteger(command.id) || !Object.hasOwn(actions, command.type)) return;
      try {
        const result = await actions[command.type](command);
        send({type:'atelier:result', id:command.id, value:result});
      } catch (error) {
        send({type:'atelier:result', id:command.id, error:error.message || String(error), errorCode:error.code});
      }
    });
    send({type:'atelier:ready'});
  }
  window.AtelierWorkspace = {read, annotate, remove, project, install};
})();
