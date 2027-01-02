import { getSession, onAuthChange, signOut } from '../services/authClient';
import { MAX_NOTE_LENGTH, normalizeNote } from '../services/presenceNote';
import type {
  PresenceConnectionStatus,
  PresenceFeedback,
  PresenceFeedbackKind,
} from '../services/presenceClient';
import type { SharingState } from '../services/reloadState';
import type { AuthSession } from '../types/campus';
import { el, renderKeepingFocus } from './dom';
import { createGoogleSignInLink } from './googleSignInLink';
import { createIcon, type IconName } from './icon';
import { createIconButton } from './iconButton';
import { createStatusBox, type Status } from './statusBox';
import { createSwitch } from './switch';

export interface PresenceControlsOptions {
  bannerRoot: HTMLElement;
  /** Why the last sign-in failed. */
  signInError?: string;
  onClose: () => void;
  onAskConsent: (hasName: boolean) => void;
  onShowPrivacyNotice: () => void;
  onStartSharing: () => void;
  onStopSharing: () => void;
  onShowNameChange: (show: boolean) => void;
  onNoteChange: (text: string) => void;
  onNotify: (message: string) => void;
}

const NOT_SENT_TEXTS: Partial<Record<PresenceFeedbackKind, string>> = {
  low_accuracy: 'Señal GPS débil: tu ubicación no se envía',
  outside_campus: 'Fuera del campus: tu ubicación no se envía',
};

const SEARCHING = 'Buscando tu ubicación…';

const RECOVERED: Status = { tone: 'success', title: 'Señal recuperada' };
const RECOVERED_MS = 5000;

function createTextButton(
  label: string,
  onclick: () => void
): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      className: 'text-link min-h-control-md text-label-md',
      onclick,
    },
    label
  );
}

export class PresenceControls {
  private readonly options: PresenceControlsOptions;

  private session: AuthSession | null = getSession();
  private consentAccepted = false; // Explícito y desactivado por defecto
  private isSharing = false;
  private showName = false;
  private note = '';
  private noteError = '';
  private connectionStatus: PresenceConnectionStatus = 'disconnected';
  /** Stays while the map tries to connect again. */
  private connectionProblem: Status | null = null;
  private feedback: PresenceFeedback | null = null;
  /** Null without a connection, when it is unknown. */
  private peopleCount: number | null = null;
  private hasLostSignal = false;
  private recoveryTimer: number | null = null;
  private readonly unsubscribeAuth: () => void;

  // Updated in place: a full render would drop the keyboard focus
  private readonly title = el('h2', {
    id: 'people-title',
    className: 'step-title',
    tabIndex: -1,
  });
  private readonly subtitle = el('p', {
    className:
      'm-0 mt-[2px] flex items-center gap-[6px] text-body-sm text-secondary empty:hidden',
  });
  private readonly content = el('div', {
    className: 'custom-scroll min-h-0 overflow-y-auto p-4 short:pt-2',
  });
  private readonly statusSlot = el('div', { className: '[&>*]:mb-4' });
  private shownStatus: Status | null = null;
  private readonly revokeButton = createTextButton('Revocar permiso', () => {
    this.consentAccepted = false;
    if (this.isSharing) this.options.onStopSharing();
    else this.render();
  });
  private readonly privacyButton = createTextButton('aviso de privacidad', () =>
    this.options.onShowPrivacyNotice()
  );
  private readonly shareButton = el('button', {
    type: 'button',
    onclick: () => {
      if (this.isSharing) this.options.onStopSharing();
      else if (this.consentAccepted) this.options.onStartSharing();
      else this.options.onAskConsent(Boolean(this.session?.name));
    },
  });
  private readonly showNameSwitch = createSwitch('Mostrar mi nombre', (show) =>
    this.changeShowName(show)
  );
  private readonly noteInput = el('input', {
    id: 'presence-note-input',
    type: 'text',
    maxLength: MAX_NOTE_LENGTH,
    autocomplete: 'off',
    className: 'text-field h-control-md min-w-0 flex-1 px-3',
    placeholder: 'Estoy en la biblioteca',
  });
  private readonly bannerIcon = el('span', { className: 'shrink-0' });
  private readonly bannerText = el('span', { className: 'min-w-0' });
  private readonly banner = this.createBanner();

  constructor(root: HTMLElement, options: PresenceControlsOptions) {
    this.options = options;
    this.statusSlot.setAttribute('role', 'status');
    root.replaceChildren(
      el(
        'header',
        { className: 'flex shrink-0 items-start gap-2 px-4 pt-4' },
        el(
          'div',
          { className: 'min-w-0 flex-1 pt-[6px]' },
          this.title,
          this.subtitle
        ),
        createIconButton('close', 'Cerrar Personas', options.onClose, '-mr-2')
      ),
      this.content
    );

    this.unsubscribeAuth = onAuthChange((session) => {
      this.session = session;
      if (!session) {
        this.isSharing = false;
        this.consentAccepted = false;
        this.showName = false;
        this.resetNote();
      }
      this.render();
    });

    this.render();
  }

  public setConnectionStatus(
    status: PresenceConnectionStatus,
    detail = ''
  ): void {
    this.connectionStatus = status;
    if (status === 'connected') {
      this.connectionProblem = null;
      // It can be about the connection, which is back
      if (this.feedback?.kind === 'unavailable') this.feedback = null;
    } else if (status !== 'connecting') {
      this.connectionProblem = {
        // Once disconnected, it does not try again
        tone: status === 'error' ? 'warning' : 'danger',
        title: 'Sin conexión',
        detail: detail || 'No hay conexión con el servidor.',
      };
    }
    this.updateStatus();
  }

  public setPeopleCount(count: number | null): void {
    this.peopleCount = count;
    this.updateSubtitle();
  }

  public setSharing(sharing: boolean): void {
    this.isSharing = sharing;
    this.feedback = null;
    this.hasLostSignal = false;
    this.endRecovery();
    if (!sharing) {
      this.showName = false;
      this.resetNote();
    }
    this.render();
  }

  /** Null unless the person is sharing. */
  public getSharing(): SharingState | null {
    if (!this.isSharing || !this.session) return null;
    return {
      sessionExpiresAt: this.session.expiresAt,
      showName: this.showName,
      note: this.note,
    };
  }

  /** The person accepted to be seen, with or without their name. */
  public acceptConsent(showName: boolean): void {
    this.consentAccepted = true;
    this.options.onStartSharing();
    if (this.isSharing && showName) this.changeShowName(true);
    this.render();
  }

  /** Goes on with what the person had accepted before reloading the page. */
  public resumeSharing({ showName, note }: SharingState): void {
    this.consentAccepted = true;
    this.showName = showName;
    this.options.onShowNameChange(showName);
    this.note = note;
    this.noteInput.value = note;
    this.options.onNoteChange(note);
    this.options.onStartSharing();
  }

  public clearNote(): void {
    this.resetNote();
    this.render();
  }

  public setFeedback(feedback: PresenceFeedback): void {
    // The person only reads this after they return, when the map already looks
    // for their location again
    const isPaused = feedback.kind === 'paused_background';
    this.feedback = isPaused ? null : feedback;
    this.updateStatus();
  }

  public dispose(): void {
    this.unsubscribeAuth();
    this.endRecovery();
    this.options.bannerRoot.innerHTML = '';
  }

  private changeShowName(show: boolean): void {
    this.showName = show;
    this.showNameSwitch.input.checked = show;
    this.options.onShowNameChange(show);
    this.updateSubtitle();
  }

  private resetNote(): void {
    this.note = '';
    this.noteError = '';
    this.noteInput.value = '';
  }

  /** What the person should know now, or null if all is well. */
  private getStatus(): Status | null {
    const { connectionProblem, feedback } = this;
    if (!this.isSharing) {
      const isDenied = feedback?.kind === 'permission_denied';
      const cannotShare = isDenied || feedback?.kind === 'unsupported';
      if (connectionProblem && !cannotShare) return connectionProblem;
      if (!feedback) return null;
      const title = feedback.message;
      if (feedback.kind === 'stopped') return { tone: 'success', title };
      return {
        tone: 'danger',
        title,
        detail: isDenied ? 'Activa la ubicación en tu navegador.' : undefined,
      };
    }
    if (connectionProblem) {
      return {
        ...connectionProblem,
        title: 'Sin conexión: tu ubicación no se envía',
      };
    }
    if (this.connectionStatus !== 'connected') return null;
    if (!feedback || feedback.kind === 'sharing_active') return null;
    return {
      tone: 'warning',
      title: NOT_SENT_TEXTS[feedback.kind] ?? SEARCHING,
      detail: feedback.message,
    };
  }

  private updateStatus(): void {
    const status = this.getStatus();
    if (status) {
      this.endRecovery();
      if (this.isSharing) this.hasLostSignal = true;
    } else if (this.feedback?.kind === 'sharing_active' && this.hasLostSignal) {
      this.hasLostSignal = false;
      this.recoveryTimer = window.setTimeout(() => {
        this.endRecovery();
        this.updateStatus();
      }, RECOVERED_MS);
    }
    const shown = status ?? (this.recoveryTimer === null ? null : RECOVERED);
    // Screen readers would read it again
    if (JSON.stringify(shown) !== JSON.stringify(this.shownStatus)) {
      this.shownStatus = shown;
      this.statusSlot.replaceChildren(
        ...(shown ? [createStatusBox(shown)] : [])
      );
    }
    this.updateSubtitle();
    this.renderBanner(status);
  }

  private endRecovery(): void {
    if (this.recoveryTimer !== null) window.clearTimeout(this.recoveryTimer);
    this.recoveryTimer = null;
  }

  private updateSubtitle(): void {
    const [icon, text] = this.formatSubtitle();
    this.subtitle.replaceChildren(
      ...(text ? [createIcon(icon), el('span', {}, text)] : [])
    );
  }

  private formatSubtitle(): [icon: IconName, text: string] {
    if (!this.session) return ['people', ''];
    const isConnecting =
      this.connectionStatus !== 'connected' && !this.connectionProblem;
    if (!this.isSharing) {
      if (isConnecting) return ['people', 'Conectando…'];
      const count = this.peopleCount;
      if (count === null) return ['people', ''];
      const verb = count === 1 ? 'comparte' : 'comparten';
      return ['people', `${count} ${verb} su ubicación`];
    }
    const name = this.showName ? 'Con tu nombre' : 'Sin tu nombre';
    if (isConnecting) return ['sharing', `${name}, conectando…`];
    if (!this.feedback) return ['sharing', `${name}, buscando tu ubicación…`];
    return this.feedback.kind === 'sharing_active' && !this.connectionProblem
      ? ['sharing', `${name}, ±${this.feedback.accuracy}\u00a0m`]
      : ['sharing', name];
  }

  private render(): void {
    this.updateStatus();
    this.title.textContent =
      this.session && this.isSharing
        ? 'Compartes tu ubicación'
        : 'Personas en el campus';
    renderKeepingFocus(
      this.content,
      () =>
        this.session
          ? this.renderSignedInBlock(this.session)
          : this.renderAuthBlock(),
      this.title
    );
  }

  private renderAuthBlock(): HTMLElement {
    const { signInError } = this.options;
    return el(
      'div',
      { className: 'flex flex-col gap-4' },
      // Only one of them, so that both buttons fit on a small phone
      signInError
        ? createStatusBox({
            tone: 'danger',
            title: 'No se pudo iniciar sesión',
            detail: signInError,
          })
        : el(
            'p',
            { className: 'm-0 text-pretty' },
            'Con tu cuenta @uabc.edu.mx ves en el mapa a quienes comparten su ubicación.'
          ),
      createGoogleSignInLink(),
      el(
        'p',
        { className: '-my-3 text-body-sm text-secondary' },
        'Consulta antes el ',
        this.privacyButton,
        '.'
      )
    );
  }

  private renderSignedInBlock(session: AuthSession): HTMLElement {
    const box = el('div', { className: 'flex flex-col gap-4 short:gap-2' });
    this.shareButton.className = `w-full ${this.isSharing ? 'button-stop' : 'button-brand'}`;
    if (this.isSharing) {
      this.shareButton.replaceChildren('Dejar de compartir');
    } else {
      this.shareButton.replaceChildren(
        createIcon('sharing'),
        'Compartir mi ubicación'
      );
      box.append(
        el(
          'p',
          { className: 'm-0 text-pretty' },
          'Toca a una persona en el mapa para ver su nota. Tú apareces solo si compartes.'
        )
      );
    }
    box.append(el('div', {}, this.statusSlot, this.shareButton));
    if (this.isSharing) {
      this.showNameSwitch.input.checked = this.showName;
      if (session.name) box.append(this.showNameSwitch.row);
      box.append(this.renderNoteForm());
    }
    box.append(this.renderFooter(session));
    return box;
  }

  private renderFooter(session: AuthSession): HTMLElement {
    return el(
      'div',
      {
        className:
          '-my-2 flex items-center gap-4 text-body-sm text-secondary [&>button]:shrink-0',
      },
      el(
        'span',
        { className: 'mr-auto min-w-0 wrap-anywhere' },
        session.name ? `Sesión de ${session.name}` : 'Sesión iniciada'
      ),
      ...(this.consentAccepted ? [this.revokeButton] : []),
      createTextButton('Salir', () => {
        this.options.onStopSharing();
        signOut().catch((err: unknown) => {
          console.error(err);
          this.options.onNotify(
            'No se pudo cerrar la sesión. Inténtalo de nuevo.'
          );
        });
      })
    );
  }

  private renderNoteForm(): HTMLElement {
    const saveNote = (raw: string): void => {
      const text = normalizeNote(raw);
      if (text === null) {
        this.noteError = 'La nota no puede llevar enlaces.';
      } else {
        this.note = text;
        this.noteError = '';
        this.noteInput.value = text;
        this.options.onNoteChange(text);
        this.options.onNotify(text ? 'Nota publicada.' : 'Nota borrada.');
      }
      this.render();
      this.noteInput.focus();
    };
    const actions = el(
      'div',
      { className: 'flex gap-2' },
      this.noteInput,
      el(
        'button',
        {
          type: 'submit',
          className: 'button-quiet shrink-0',
          ariaLabel: this.note ? 'Cambiar nota' : 'Publicar nota',
        },
        this.note ? 'Cambiar' : 'Publicar'
      )
    );
    if (this.note) {
      actions.append(
        createIconButton('close', 'Borrar nota', () => saveNote(''))
      );
    }
    return el(
      'form',
      {
        className: 'm-0 flex flex-col gap-2',
        onsubmit: (e: SubmitEvent) => {
          e.preventDefault();
          saveNote(this.noteInput.value);
        },
      },
      el(
        'label',
        { className: 'text-label-md', htmlFor: this.noteInput.id },
        'Tu nota'
      ),
      actions,
      ...(this.noteError ? [this.renderNoteError()] : []),
      el(
        'p',
        { className: 'm-0 text-body-sm text-pretty text-secondary' },
        'La ve cualquier cuenta de la UABC y se borra cuando dejas de compartir. No escribas datos personales.'
      )
    );
  }

  private renderNoteError(): HTMLElement {
    const error = el(
      'p',
      {
        className: 'm-0 flex items-center gap-[6px] text-body-sm font-medium',
      },
      createIcon('warning'),
      this.noteError
    );
    error.setAttribute('role', 'alert');
    return error;
  }

  private createBanner(): HTMLElement {
    return el(
      'div',
      {
        className:
          'sharing-pill fade-in-up panel pointer-events-auto flex max-w-full items-center gap-2 rounded-full px-4 font-body text-label-md text-primary shadow-sm',
      },
      this.bannerIcon,
      this.bannerText,
      el(
        'button',
        {
          type: 'button',
          className: 'text-link ml-2 min-h-control-md shrink-0 text-label-md',
          onclick: () => this.stopFromBanner(),
        },
        'Detener'
      )
    );
  }

  private stopFromBanner(): void {
    this.options.onStopSharing();
    if (this.feedback?.kind === 'stopped') {
      this.options.onNotify(this.feedback.message);
    }
  }

  private renderBanner(status: Status | null): void {
    const { bannerRoot } = this.options;
    if (!this.isSharing) {
      bannerRoot.replaceChildren();
      return;
    }
    this.bannerIcon.replaceChildren(createIcon(status ? 'warning' : 'sharing'));
    this.bannerText.textContent = status?.title ?? this.formatSharing();
    if (!this.banner.isConnected) bannerRoot.replaceChildren(this.banner);
  }

  private formatSharing(): string {
    if (this.connectionStatus !== 'connected') return 'Conectando…';
    return this.feedback ? 'Compartes tu ubicación' : SEARCHING;
  }
}
