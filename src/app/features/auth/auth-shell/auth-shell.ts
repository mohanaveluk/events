import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { APP_CONFIG } from '../../../core/configs/app.config.constants';

/** Centered branded card used by the sign-in, registration and password pages. */
@Component({
  selector: 'app-auth-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <main class="auth">
      <section class="auth__card" aria-labelledby="auth-title">
        <a class="auth__brand" routerLink="/" title="Back to website">
          <span class="auth__mark">P</span>
          <span>
            <strong>{{ app.brandShort }}</strong>
            <small>Business Office</small>
          </span>
        </a>
        <h1 id="auth-title">{{ heading() }}</h1>
        @if (subheading()) {
          <p class="auth__sub">{{ subheading() }}</p>
        }
        <ng-content />
      </section>
      <a class="auth__back" routerLink="/">
        <span class="material-icons" aria-hidden="true">arrow_back</span> Back to website
      </a>
    </main>
  `,
  styles: `
    .auth {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 18px;
      padding: 32px 16px;
      background:
        radial-gradient(circle at 15% 15%, rgba(200, 167, 78, 0.18), transparent 50%),
        radial-gradient(circle at 85% 85%, rgba(200, 167, 78, 0.12), transparent 45%),
        var(--brand-secondary);
    }
    .auth__card {
      width: 100%;
      max-width: 440px;
      background: #fff;
      border-radius: var(--brand-radius);
      box-shadow: var(--brand-shadow);
      padding: clamp(24px, 5vw, 40px);
    }
    .auth__brand {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 24px;
    }
    .auth__mark {
      display: grid;
      place-items: center;
      width: 42px;
      height: 42px;
      border-radius: 12px;
      background: linear-gradient(135deg, var(--brand-gold), var(--brand-gold-dark));
      color: #fff;
      font-weight: 700;
      font-size: 1.2rem;
    }
    .auth__brand strong {
      display: block;
      font-size: 1.15rem;
      color: var(--brand-ink);
    }
    .auth__brand small {
      color: var(--brand-gold-dark);
      font-size: 0.72rem;
      letter-spacing: 1.5px;
      text-transform: uppercase;
    }
    h1 {
      font-size: 1.6rem;
      margin: 0 0 4px;
    }
    .auth__sub {
      color: var(--brand-muted);
      margin: 0 0 22px;
      font-size: 0.95rem;
    }
    .auth__back {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--brand-gold-dark);
      font-size: 0.9rem;
    }
    .auth__back .material-icons {
      font-size: 18px;
    }
  `,
})
export class AuthShellComponent {
  readonly heading = input.required<string>();
  readonly subheading = input<string>('');
  protected readonly app = APP_CONFIG;
}
