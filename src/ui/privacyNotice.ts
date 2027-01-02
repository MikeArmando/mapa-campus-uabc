import { createBackStep } from './backStep';
import { el } from './dom';

const TITLE_ID = 'privacy-notice-title';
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
    {
      href: PRIVACY_NOTICE_URL,
      target: '_blank',
      rel: 'noopener',
      className: 'text-link',
    },
    text
  );
}

/** Shows the notice to read it, without asking for consent. */
export function renderPrivacyNotice(
  root: HTMLElement,
  onBack: () => void
): void {
  const step = createBackStep(
    {
      title: el(
        'h2',
        { id: TITLE_ID, className: 'step-title', tabIndex: -1 },
        'Aviso de privacidad'
      ),
      backLabel: 'Volver a Personas',
      onBack,
    },
    el(
      'div',
      {
        className:
          'custom-scroll -mx-4 -mb-4 flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-4 select-text',
      },
      ...SIMPLIFIED_NOTICE.map((text) =>
        el('p', { className: 'm-0 text-pretty wrap-anywhere' }, text)
      ),
      el(
        'p',
        { className: 'm-0' },
        createPrivacyNoticeLink('Aviso de privacidad integral')
      )
    )
  );
  root.replaceChildren(step);
}
