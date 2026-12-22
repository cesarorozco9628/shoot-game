// La dirección de la página y cómo se comparte: una sala se abre con #sala-CÓDIGO.
const MARK = '#sala-';

export const Address = {
  room: () => location.hash.startsWith(MARK) ? location.hash.slice(MARK.length) : '',
  roomLink: code => `${location.origin}${location.pathname}${MARK}${code}`,
  enterRoom(code) { history.replaceState(null, '', MARK + code); },
  leaveRoom() { if (location.hash.startsWith(MARK)) history.replaceState(null, '', location.pathname + location.search); },
  canShare: touch => !!navigator.share && touch,
  // En el teléfono abre el menú de compartir; si no, copia el enlace y devuelve 'copied'.
  async share(what, touch) {
    if (Address.canShare(touch)) { await navigator.share(what); return 'shared'; }
    await navigator.clipboard.writeText(what.url); return 'copied';
  },
};
