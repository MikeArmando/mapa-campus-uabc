import { getSession, onAuthChange, signOut } from '../services/authClient';
import { MAX_NOTE_LENGTH, normalizeNote } from '../services/presenceNote';
import type {
  PresenceConnectionStatus,
  PresenceFeedback,
  PresenceFeedbackKind,
} from '../services/presenceClient';
import type { SharingState } from '../services/reloadState';
import type { AuthSession } from '../types/campus';
import { openConsentModal } from './consentModal';
import { el } from './dom';
import { createGoogleSignInLink } from './googleSignInLink';
import { createIcon } from './icon';
import { openPrivacyNotice } from './privacyNotice';

export interface PresenceControlsOptions {
  modalRoot: HTMLElement;
  bannerRoot: HTMLElement;
  /** Why the last sign-in failed. */
  signInError?: string;
  onStartSharing: () => void;
  onStopSharing: () => void;
  onShowNameChange: (show: boolean) => void;
  onNoteChange: (text: string) => void;
  onNotify: (message: string) => void;
}

const FEEDBACK_TONES: Partial<Record<PresenceFeedbackKind, string>> = {
  sharing_active: ' is-teal',
  permission_denied: ' is-danger',
  unsupported: ' is-danger',
  low_accuracy: ' is-warn',
  outside_campus: ' is-warn',
  paused_background: ' is-warn',
};

const NOT_SENT_TEXTS: Partial<Record<PresenceFeedbackKind, string>> = {
  low_accuracy: 'Señal GPS débil: tu ubicación no se envía',
  outside_campus: 'Fuera del campus: tu ubicación no se envía',
};

function createTextButton(
  label: string,
  onclick: () => void
): HTMLButtonElement {
  return el(
    'button',
    { type: 'button', className: 'link-btn', onclick },
    label
  );
}

export class PresenceControls {
  private readonly root: HTMLElement;
  private readonly options: PresenceControlsOptions;

  private session: AuthSession | null = getSession();
  private consentAccepted = false; // Explícito y desactivado por defecto
  private isSharing = false;
  private showName = false;
  private note = '';
  private noteError = '';
  private connectionStatus: PresenceConnectionStatus = 'disconnected';
  private connectionDetail = '';
  private feedback: PresenceFeedback | null = null;
  private readonly unsubscribeAuth: () => void;

  // Updated in place: a full render would drop the keyboard focus
  private readonly statusTitle = el('div', {
    className: 'sharing-status-title',
  });
  private readonly statusDetail = el('div');
  private readonly statusBox = el('div');
  private readonly feedbackBox = el('div');
  private readonly connectionText = el('div', {
    className: 'connection-problem text-muted',
  });
  private readonly consentButton = createTextButton('Consentimiento', () =>
    this.openConsent(false)
  );
  private readonly privacyButton = el(
    'button',
    {
      type: 'button',
      className: 'link-btn',
      onclick: () => openPrivacyNotice(this.options.modalRoot),
    },
    'aviso de privacidad'
  );
  private readonly shareButton = el('button', {
    type: 'button',
    onclick: () => {
      if (this.isSharing) this.options.onStopSharing();
      else if (this.consentAccepted) this.options.onStartSharing();
      else this.openConsent(true);
    },
  });
  private readonly showNameCheckbox = el('input', {
    type: 'checkbox',
    onchange: () => {
      this.showName = this.showNameCheckbox.checked;
      this.options.onShowNameChange(this.showName);
      this.renderAll();
    },
  });
  private readonly noteInput = el('input', {
    id: 'presence-note-input',
    type: 'text',
    maxLength: MAX_NOTE_LENGTH,
    autocomplete: 'off',
    className: 'text-input',
    placeholder: 'Estoy en la biblioteca',
  });
  private readonly bannerText = el('span');
  private readonly banner = this.createBanner();

  constructor(root: HTMLElement, options: PresenceControlsOptions) {
    this.root = root;
    this.options = options;
    this.connectionText.setAttribute('role', 'status');

    this.unsubscribeAuth = onAuthChange((session) => {
      this.session = session;
      if (!session) {
        this.isSharing = false;
        this.consentAccepted = false;
        this.showName = false;
        this.resetNote();
      }
      this.renderAll();
    });

    this.renderAll();
  }

  public setConnectionStatus(
    status: PresenceConnectionStatus,
    detail = ''
  ): void {
    this.connectionStatus = status;
    this.connectionDetail = detail;
    this.updateConnectionText();
    this.updateStatus();
    this.renderBanner();
  }

  public setSharing(sharing: boolean): void {
    this.isSharing = sharing;
    if (!sharing) {
      this.showName = false;
      this.resetNote();
    }
    this.renderAll();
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
    const isFirst = this.feedback === null;
    this.feedback = feedback;
    if (isFirst) this.render();
    else {
      this.updateFeedbackBox();
      this.updateStatus();
    }
    this.renderBanner();
  }

  public dispose(): void {
    this.unsubscribeAuth();
    this.options.modalRoot.innerHTML = '';
    this.options.bannerRoot.innerHTML = '';
  }

  private renderAll(): void {
    this.render();
    this.renderBanner();
  }

  private resetNote(): void {
    this.note = '';
    this.noteError = '';
    this.noteInput.value = '';
  }

  private updateConnectionText(): void {
    this.connectionText.textContent = this.formatConnectionProblem();
  }

  private updateStatus(): void {
    const isConnected = this.connectionStatus === 'connected';
    const kind = this.feedback?.kind;
    const tone = isConnected ? kind && FEEDBACK_TONES[kind] : ' is-warn';
    this.statusBox.className = `info-box sharing-status${tone ?? ''}`;
    this.statusTitle.textContent = this.formatStatus();
    this.statusDetail.textContent = isConnected
      ? kind === 'sharing_active'
        ? ''
        : (this.feedback?.message ?? '')
      : this.formatConnectionProblem();
  }

  private updateFeedbackBox(): void {
    if (!this.feedback) return;
    const { kind, message } = this.feedback;
    this.feedbackBox.className = `info-box${FEEDBACK_TONES[kind] ?? ''}`;
    this.feedbackBox.textContent = message;
  }

  private render(): void {
    const focused = document.activeElement;
    this.updateConnectionText();
    this.updateFeedbackBox();
    this.updateStatus();
    this.root.replaceChildren(
      this.session
        ? this.renderSignedInBlock(this.session)
        : this.renderAuthBlock()
    );
    if (focused instanceof HTMLElement && this.root.contains(focused)) {
      focused.focus({ preventScroll: true });
    }
  }

  private renderAuthBlock(): HTMLElement {
    const box = el(
      'div',
      { className: 'presence-section' },
      el(
        'div',
        { className: 'sign-in-intro' },
        'Inicia sesión con tu cuenta @uabc.edu.mx para ver en el mapa las figuras animadas de quienes comparten su ubicación.'
      )
    );
    const { signInError } = this.options;
    if (signInError) {
      box.append(el('div', { className: 'info-box is-danger' }, signInError));
    }
    box.append(
      createGoogleSignInLink(),
      el(
        'div',
        { className: 'sign-in-privacy text-muted' },
        'Consulta antes el ',
        this.privacyButton
      )
    );
    return box;
  }

  private renderSignedInBlock(session: AuthSession): HTMLElement {
    this.shareButton.className = `btn-primary ${this.isSharing ? 'btn-danger' : 'btn-teal'}`;
    this.shareButton.replaceChildren(
      ...(this.isSharing
        ? ['Detener']
        : [createIcon('sharing'), 'Compartir ubicación'])
    );
    const box = el('div', { className: 'presence-section' });
    if (this.isSharing) {
      box.append(this.renderStatus());
    } else {
      box.append(
        el(
          'div',
          { className: 'sign-in-intro' },
          'Las personas que comparten su ubicación aparecen en el mapa como figuras animadas. Comparte la tuya desde el campus para que aparezca tu figura.'
        ),
        this.shareButton
      );
      if (this.feedback) box.append(this.feedbackBox);
    }
    if (session.name) box.append(this.renderShowNameToggle(session.name));
    if (this.isSharing) box.append(this.renderNoteForm());
    else box.append(this.connectionText);
    box.append(this.renderFooter(session));
    return box;
  }

  private renderStatus(): HTMLElement {
    const text = el(
      'div',
      { className: 'sharing-status-text' },
      this.statusTitle,
      this.statusDetail
    );
    text.setAttribute('role', 'status');
    this.statusBox.replaceChildren(text, this.shareButton);
    return this.statusBox;
  }

  private renderFooter(session: AuthSession): HTMLElement {
    return el(
      'div',
      { className: 'presence-footer' },
      el(
        'span',
        {},
        session.name ? `Sesión de ${session.name}` : 'Sesión iniciada'
      ),
      this.consentButton,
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

  private renderShowNameToggle(name: string): HTMLElement {
    this.showNameCheckbox.checked = this.showName;
    return el(
      'label',
      { className: 'plain-checkbox' },
      this.showNameCheckbox,
      el('span', {}, `Mostrar mi nombre (${name}) a cualquier cuenta UABC`)
    );
  }

  private renderNoteForm(): HTMLElement {
    const saveNote = (raw: string): void => {
      const text = normalizeNote(raw);
      if (text === null) {
        this.noteError = `La nota admite hasta ${MAX_NOTE_LENGTH} caracteres y no puede llevar enlaces.`;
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
      { className: 'note-form-row' },
      this.noteInput,
      el(
        'button',
        {
          type: 'submit',
          className: 'btn-secondary',
          ariaLabel: this.note ? 'Cambiar nota' : 'Publicar nota',
        },
        this.note ? 'Cambiar' : 'Publicar'
      )
    );
    if (this.note) {
      actions.append(
        el(
          'button',
          {
            type: 'button',
            className: 'btn-secondary',
            ariaLabel: 'Borrar nota',
            onclick: () => saveNote(''),
          },
          'Borrar'
        )
      );
    }
    const form = el(
      'form',
      {
        className: 'presence-field',
        onsubmit: (e: SubmitEvent) => {
          e.preventDefault();
          saveNote(this.noteInput.value);
        },
      },
      el(
        'label',
        { className: 'field-label', htmlFor: this.noteInput.id },
        'Tu nota'
      ),
      actions,
      el(
        'div',
        { className: 'text-muted' },
        'La ve cualquier cuenta UABC y se borra al detenerte. No escribas datos personales.'
      )
    );
    if (this.noteError) {
      const error = el(
        'div',
        { className: 'info-box is-danger' },
        this.noteError
      );
      error.setAttribute('role', 'alert');
      form.append(error);
    }
    return form;
  }

  private formatConnectionProblem(): string {
    if (this.connectionStatus === 'connected') return '';
    if (this.connectionStatus === 'connecting') return 'Conectando…';
    return this.connectionDetail || 'Sin conexión con el servidor.';
  }

  private createBanner(): HTMLElement {
    const dot = el('span', { className: 'sharing-pill-dot' });
    dot.setAttribute('aria-hidden', 'true');
    return el(
      'div',
      { className: 'sharing-pill fade-in-up' },
      dot,
      this.bannerText,
      el(
        'button',
        {
          type: 'button',
          className: 'sharing-stop-mini',
          onclick: () => this.options.onStopSharing(),
        },
        'Detener'
      )
    );
  }

  private renderBanner(): void {
    const { bannerRoot } = this.options;
    if (!this.isSharing) {
      bannerRoot.replaceChildren();
      return;
    }

    this.bannerText.textContent = this.formatStatus();
    if (!this.banner.isConnected) bannerRoot.replaceChildren(this.banner);
  }

  private formatStatus(): string {
    if (this.connectionStatus !== 'connected') {
      return 'Sin conexión: tu ubicación no se envía';
    }
    if (this.feedback?.kind === 'sharing_active') {
      return `Compartiendo ${
        this.showName ? 'con tu nombre' : 'sin nombre'
      } (±${this.feedback.accuracy}\u00a0m)`;
    }
    return (
      (this.feedback && NOT_SENT_TEXTS[this.feedback.kind]) ??
      'Buscando tu ubicación…'
    );
  }

  private openConsent(startAfterAccept: boolean): void {
    openConsentModal(this.options.modalRoot, {
      accepted: this.consentAccepted,
      acceptLabel: startAfterAccept
        ? 'Aceptar y compartir'
        : 'Guardar consentimiento',
      onAccept: () => {
        this.consentAccepted = true;
        this.render();
        if (startAfterAccept) this.options.onStartSharing();
      },
      onReject: () => {
        if (this.consentAccepted) {
          this.consentAccepted = false;
          this.options.onStopSharing();
        }
        this.render();
      },
    });
  }
}
