import { openDialog } from './dialog';
import { el } from './dom';

const PRIVACY_NOTICE_URL = '/privacidad.html';

const { VITE_PRIVACY_NAME, VITE_PRIVACY_ADDRESS, VITE_PRIVACY_EMAIL } =
  import.meta.env;

const SIMPLIFIED_NOTICE = [
  `${VITE_PRIVACY_NAME}, con domicilio en ${VITE_PRIVACY_ADDRESS}, es responsable de Mapa Campus UABC, un proyecto independiente que la UABC no opera.`,
  'Al usar el mapa se tratan tu dirección IP y datos técnicos de tu navegador, para entregarte el sitio y protegerlo contra abusos. Para mostrarte dónde estás y ayudarte a llegar a un edificio, el mapa usa tu ubicación solo en tu dispositivo. Si recargas la página, ambas funciones continúan, porque tu navegador las recuerda en esa pestaña, junto con el edificio destino.',
  'Iniciar sesión y compartir tu ubicación son opcionales. Si inicias sesión, también se tratan los datos de tu cuenta institucional de Google y los reportes que hagas. Si compartes, se tratan además tu ubicación exacta y las notas que escribas. Estos datos sirven para comprobar que tu cuenta es de la UABC, mostrarte en el mapa, moderar las notas y evitar abusos. Tratamos tu ubicación como dato sensible.',
  `Compartir tu ubicación, mostrar tu nombre y escribir una nota requieren tu consentimiento. Las demás finalidades son necesarias para el servicio. No usamos tus datos para publicidad. Para limitar su uso o divulgación, escribe a ${VITE_PRIVACY_EMAIL}.`,
  'Si compartes, te ve cualquier persona que entre con una cuenta de la UABC, incluido el personal. Recargar la página no detiene el compartir: tu navegador guarda en esa pestaña tu nota, la opción de mostrar tu nombre y la hora en que caduca tu sesión. Puedes dejar de compartir desde el mapa en cualquier momento.',
];

/** Opens in another tab, so that the person keeps their place in the map. */
export function createPrivacyNoticeLink(text: string): HTMLElement {
  return el(
    'a',
    { href: PRIVACY_NOTICE_URL, target: '_blank', rel: 'noopener' },
    text
  );
}

function createPrivacyNotice(): HTMLElement {
  return el(
    'div',
    { className: 'privacy-notice' },
    ...SIMPLIFIED_NOTICE.map((text) => el('p', {}, text)),
    createPrivacyNoticeLink('Aviso de privacidad integral')
  );
}

/** Shows the notice to read it, without asking for consent. */
export function openPrivacyNotice(root: HTMLElement): void {
  const dialog = openDialog(
    root,
    'Aviso de privacidad',
    createPrivacyNotice(),
    el(
      'div',
      { className: 'building-actions' },
      el(
        'button',
        {
          type: 'button',
          className: 'btn-secondary',
          onclick: () => dialog.close(),
        },
        'Cerrar'
      )
    )
  );
}
