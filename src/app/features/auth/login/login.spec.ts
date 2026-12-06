import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { LoginComponent, safeReturnUrl } from './login';

describe('safeReturnUrl', () => {
  it.each([
    [undefined, '/admin'],
    ['/admin/profile', '/admin/profile'],
    ['https://evil.example', '/admin'],
    ['//evil.example/path', '/admin'],
    ['/login?returnUrl=/x', '/admin'],
  ])('%j -> %j', (input, expected) => expect(safeReturnUrl(input)).toBe(expected));
});

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let auth: { login: ReturnType<typeof vi.fn> };
  let router: Router;
  let el: HTMLElement;

  const type = (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async () => {
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    auth = { login: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(LoginComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('does not call the API when the form is invalid', async () => {
    await submit();
    expect(auth.login).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Enter a valid email address.');
  });

  it('signs in with a normalised email and goes to the return URL', async () => {
    fixture.componentRef.setInput('returnUrl', '/admin/profile');
    auth.login.mockReturnValue(of({}));
    type('#email', '  Admin@Palmo.TEST ');
    type('#password', 'secret');
    await submit();
    expect(auth.login).toHaveBeenCalledWith('admin@palmo.test', 'secret');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/admin/profile');
  });

  it('shows the API message inline and clears the password on failure', async () => {
    auth.login.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            error: { success: false, message: 'Invalid email or password', error: 'INVALID_CREDENTIALS' },
          }),
      ),
    );
    type('#email', 'admin@palmo.test');
    type('#password', 'wrong');
    await submit();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Invalid email or password');
    expect(el.querySelector<HTMLInputElement>('#password')!.value).toBe('');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('explains an expired session', async () => {
    fixture.componentRef.setInput('reason', 'expired');
    fixture.detectChanges();
    expect(el.textContent).toContain('Your session ended');
  });
});
