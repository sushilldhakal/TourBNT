"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Logo from "@/components/icons/Logo";
import { DEFAULT_BANNER } from "@/components/layout/PageBanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loginUser } from "@/lib/api/users";
import { api, apiErrorMessage, extractResponseData } from "@/lib/api/apiClient";
import useUserStore, { type User } from "@/lib/store/useUserStore";
import { canAccessDashboard, signedInHome } from "@tourbnt/shared";
import { Mail, Lock, UserIcon, Phone, CheckCircle2, Loader2, EyeIcon, EyeOffIcon } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { FacebookSignInButton } from '@/components/auth/FacebookSignInButton';
import { PasskeySignInButton } from '@/components/auth/PasskeySignInButton';

function LoginPageContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { toast } = useToast();
    const { user, setUser } = useUserStore();

    // Redirect already-logged-in users: dashboard access → /dashboard, else → /
    const [checkingAuth, setCheckingAuth] = useState(true);
    const hasRedirectedRef = useRef(false);

    useEffect(() => {
        let cancelled = false;
        const redirectParam = searchParams.get('redirect');
        const targetFromRedirect = redirectParam ? decodeURIComponent(redirectParam) : null;

        const redirectIfLoggedIn = (roles: string) => {
            if (hasRedirectedRef.current) return;
            hasRedirectedRef.current = true;
            if (canAccessDashboard(roles)) {
                const path = targetFromRedirect && targetFromRedirect.startsWith('/dashboard') ? targetFromRedirect : '/dashboard';
                router.replace(path);
            } else if (targetFromRedirect && (targetFromRedirect.startsWith('/account') || targetFromRedirect.startsWith('/dashboard'))) {
                router.replace('/account');
            } else {
                router.replace('/');
            }
        };

        if (user.id && user.roles) {
            redirectIfLoggedIn(user.roles);
            return;
        }

        const AUTH_CHECK_TIMEOUT_MS = 8000;

        const checkExistingAuth = async () => {
            const timeoutId = setTimeout(() => {
                if (!cancelled) setCheckingAuth(false);
            }, AUTH_CHECK_TIMEOUT_MS);
            try {
                const response = await api.get('/users/me');
                if (cancelled) return;
                clearTimeout(timeoutId);

                const userData = extractResponseData<User>(response);

                if (!userData?.id) {
                    setCheckingAuth(false);
                    return;
                }

                const roles = Array.isArray(userData.roles)
                    ? (userData.roles[0] ?? '')
                    : (userData.roles ?? '');
                setUser({ ...userData, roles });

                redirectIfLoggedIn(roles);
            } catch {
                if (!cancelled) {
                    clearTimeout(timeoutId);
                    setCheckingAuth(false);
                }
            }
        };

        checkExistingAuth();
        return () => { cancelled = true; };
    }, [router, setUser, user.id, user.roles, searchParams]);

    // Separate show/hide states for different password fields
    const [showLoginPassword, setShowLoginPassword] = useState(false);
    const [showRegisterPassword, setShowRegisterPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    // ?form=signup|forgot (or a password-reset link's ?forgottoken) opens that form.
    const formParam = searchParams.get('form');
    const urlForm = searchParams.get('forgottoken') || formParam === 'forgot' ? 'forgot' : formParam === 'signup' ? 'signup' : null;
    const [showForm, setShowForm] = useState<'login' | 'signup' | 'forgot' | 'verify'>(urlForm ?? 'login');
    const [appliedUrlForm, setAppliedUrlForm] = useState(urlForm);
    if (urlForm !== appliedUrlForm) {
        setAppliedUrlForm(urlForm);
        if (urlForm) setShowForm(urlForm);
    }
    const [keepMeSignedIn, setKeepMeSignedIn] = useState(false);
    const [errors, setErrors] = useState<{ [key: string]: string }>({});


    // Refs
    const loginEmailRef = useRef<HTMLInputElement>(null);
    const loginPasswordRef = useRef<HTMLInputElement>(null);
    const registerEmailRef = useRef<HTMLInputElement>(null);
    const registerPasswordRef = useRef<HTMLInputElement>(null);
    const registerConfirmPasswordRef = useRef<HTMLInputElement>(null);
    const registerNameRef = useRef<HTMLInputElement>(null);
    const registerPhoneRef = useRef<HTMLInputElement>(null);
    const forgotEmailRef = useRef<HTMLInputElement>(null);
    const resetPasswordRef = useRef<HTMLInputElement>(null);

    // Loading states
    const [isLoggingIn, setIsLoggingIn] = useState(false);
    const [isRegistering, setIsRegistering] = useState(false);
    const [isSendingReset, setIsSendingReset] = useState(false);
    const [isResettingPassword, setIsResettingPassword] = useState(false);

    useEffect(() => {
        const token = searchParams.get('token');

        if (token) {
            // Verify email
            api.post('/auth/verify-email', { token })
                .then(() => {
                    toast({
                        title: 'Email Verified',
                        description: 'Your email has been verified. Please login.',
                    });
                    setShowForm('login');
                })
                .catch((error: unknown) => {
                    toast({
                        title: 'Verification Failed',
                        description: apiErrorMessage(error, 'Verification failed'),
                        variant: 'destructive',
                    });
                });
        }
    }, [searchParams, toast]);


    const handleLogin = async () => {
        const email = loginEmailRef.current?.value.trim() || '';
        const password = loginPasswordRef.current?.value.trim() || '';

        const newErrors: { [key: string]: string } = {};
        if (!email) newErrors.loginEmail = 'Email is required';
        if (!password) newErrors.loginPassword = 'Password is required';

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            return;
        }

        setIsLoggingIn(true);
        try {
            // Login - server sets httpOnly cookie and returns user data
            await loginUser({ email, password, keepMeSignedIn });

            toast({
                title: 'Login Successful',
                description: 'Welcome back!',
            });

            // Client-side navigation: store is already updated by loginUser(), no reload needed
            router.replace(signedInHome(useUserStore.getState().user.roles));
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : 'Invalid credentials';
            toast({
                title: 'Login Failed',
                description: msg,
                variant: 'destructive',
            });
        } finally {
            setIsLoggingIn(false);
        }
    };

    const handleRegister = async () => {
        const email = registerEmailRef.current?.value.trim() || '';
        const password = registerPasswordRef.current?.value.trim() || '';
        const confirmPassword = registerConfirmPasswordRef.current?.value.trim() || '';
        const name = registerNameRef.current?.value.trim() || '';
        const phone = registerPhoneRef.current?.value.trim() || '';

        const newErrors: { [key: string]: string } = {};
        if (!email) newErrors.registerEmail = 'Email is required';
        if (!password) newErrors.registerPassword = 'Password is required';
        if (!confirmPassword) newErrors.registerConfirmPassword = 'Please confirm your password';
        if (password && confirmPassword && password !== confirmPassword) {
            newErrors.registerConfirmPassword = 'Passwords do not match';
        }
        if (!name) newErrors.registerName = 'Name is required';
        if (!phone) newErrors.registerPhone = 'Phone is required';

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            return;
        }

        setIsRegistering(true);
        try {
            await api.post('/auth/register', { name, email, password, phone });
            toast({
                title: 'Registration Successful',
                description: 'Please check your email to verify your account.',
            });
            setShowForm('verify');
        } catch (error: unknown) {
            const msg = error && typeof error === 'object' && 'response' in error
                ? (error as { response?: { data?: { message?: string } } }).response?.data?.message
                : undefined;
            toast({
                title: 'Registration Failed',
                description: msg ?? 'Registration failed',
                variant: 'destructive',
            });
        } finally {
            setIsRegistering(false);
        }
    };


    const handleForgotPassword = async () => {
        const email = forgotEmailRef.current?.value.trim() || '';

        if (!email) {
            setErrors({ forgotEmail: 'Email is required' });
            return;
        }

        setIsSendingReset(true);
        try {
            await api.post('/auth/forgot-password', { email });
            toast({
                title: 'Email Sent',
                description: 'Please check your email for reset instructions.',
            });
        } catch (error: unknown) {
            const msg = error && typeof error === 'object' && 'response' in error
                ? (error as { response?: { data?: { message?: string } } }).response?.data?.message
                : undefined;
            toast({
                title: 'Error',
                description: msg ?? 'Failed to send reset email',
                variant: 'destructive',
            });
        } finally {
            setIsSendingReset(false);
        }
    };

    const handleResetPassword = async () => {
        const password = resetPasswordRef.current?.value.trim() || '';
        const token = searchParams.get('forgottoken') || '';

        if (!password) {
            setErrors({ resetPassword: 'Password is required' });
            return;
        }

        setIsResettingPassword(true);
        try {
            await api.post('/auth/reset-password', { token, password });
            toast({
                title: 'Password Reset',
                description: 'Your password has been reset successfully.',
            });
            router.push('/auth/login');
        } catch (error: unknown) {
            const msg = error && typeof error === 'object' && 'response' in error
                ? (error as { response?: { data?: { message?: string } } }).response?.data?.message
                : undefined;
            toast({
                title: 'Error',
                description: msg ?? 'Failed to reset password',
                variant: 'destructive',
            });
        } finally {
            setIsResettingPassword(false);
        }
    };

    if (checkingAuth) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary/20 via-primary/10 to-secondary/20">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <div className="public-site grid min-h-screen bg-secondary/40 lg:grid-cols-2">
            {/* Brand side, wide screens only */}
            <div className="relative isolate hidden overflow-hidden bg-slate-800 text-white lg:flex lg:flex-col lg:justify-end lg:p-12">
                <Image src={DEFAULT_BANNER} alt="" fill priority sizes="50vw" className="-z-10 object-cover" />
                <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/50 to-black/30" />
                <p className="text-4xl font-bold leading-tight">Your next trip starts here</p>
                <p className="mt-3 max-w-md text-lg text-white/90">Sign in to manage bookings, save tours and message local operators.</p>
            </div>
            <div className="flex flex-col items-center justify-center p-4 py-10">
            <Link href="/" aria-label="TourBNT home" className="mb-6"><Logo width={210} height={70} /></Link>
            <div className="w-full max-w-md">
                {showForm === 'login' && (
                    <Card className="rounded-xl">
                        <CardHeader>
                            <CardTitle className="text-2xl font-bold">Welcome Back</CardTitle>
                            <CardDescription className="text-base">Sign in to your account</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-3">
                                <GoogleSignInButton
                                    keepMeSignedIn={keepMeSignedIn}
                                    onSuccess={() => { toast({ title: 'Signed in', description: 'Welcome!' }); router.replace(signedInHome(useUserStore.getState().user.roles)); }}
                                    onError={(description) => toast({ title: 'Google sign-in failed', description, variant: 'destructive' })}
                                />
                                <FacebookSignInButton
                                    keepMeSignedIn={keepMeSignedIn}
                                    onSuccess={() => { toast({ title: 'Signed in', description: 'Welcome!' }); router.replace(signedInHome(useUserStore.getState().user.roles)); }}
                                    onError={(description) => toast({ title: 'Facebook sign-in failed', description, variant: 'destructive' })}
                                />
                                <PasskeySignInButton
                                    keepMeSignedIn={keepMeSignedIn}
                                    onSuccess={() => { toast({ title: 'Signed in', description: 'Welcome!' }); router.replace(signedInHome(useUserStore.getState().user.roles)); }}
                                    onError={(description) => toast({ title: 'Passkey sign-in failed', description, variant: 'destructive' })}
                                />
                                <div className="relative text-center text-xs text-muted-foreground">
                                    <span className="relative z-10 bg-card px-2">or use your email</span>
                                    <span className="absolute left-0 right-0 top-1/2 border-t border-border" aria-hidden="true" />
                                </div>
                            </div>

                            <form className="space-y-4" noValidate onSubmit={(event) => { event.preventDefault(); void handleLogin(); }}>
                            <div className="space-y-2">
                                <Label htmlFor="email">Email</Label>
                            <div className="relative">
                                    <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="email"
                                        autoComplete="username"
                                        type="email"
                                        placeholder="your@email.com"
                                        className="pl-10"
                                        ref={loginEmailRef}
                                    />
                                </div>
                                {errors.loginEmail && <p className="text-sm text-destructive">{errors.loginEmail}</p>}
                            </div>


                            <div className="space-y-2">
                                <Label htmlFor="password">Password</Label>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="password"
                                        autoComplete="current-password"
                                        type={showLoginPassword ? 'text' : 'password'}
                                        placeholder="••••••••"
                                        className={cn('hide-password-toggle px-10')}
                                        ref={loginPasswordRef}
                                    />
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                                        onClick={() => setShowLoginPassword((prev) => !prev)}
                                    >
                                        {showLoginPassword ? (
                                            <EyeIcon className="h-4 w-4" aria-hidden="true" />
                                        ) : (
                                            <EyeOffIcon className="h-4 w-4" aria-hidden="true" />
                                        )}
                                        <span className="sr-only">{showLoginPassword ? 'Hide password' : 'Show password'}</span>
                                    </Button>
                                </div>
                                {errors.loginPassword && <p className="text-sm text-destructive">{errors.loginPassword}</p>}
                            </div>

                            <div className="flex items-center justify-between">
                                <div className="flex items-center space-x-2">
                                    <Switch
                                        id="keep-signed-in"
                                        checked={keepMeSignedIn}
                                        onCheckedChange={setKeepMeSignedIn}
                                    />
                                    <Label htmlFor="keep-signed-in" className="text-sm">Keep me signed in</Label>
                                </div>
                                <Button
                                    type="button"
                                    variant="link"
                                    className="p-0 h-auto"
                                    onClick={() => setShowForm('forgot')}
                                >
                                    Forgot password?
                                </Button>
                            </div>

                            <TurnstileWidget />

                            <Button
                                type="submit"
                                size="lg"
                                className="h-11 w-full text-base font-semibold"
                                disabled={isLoggingIn}
                            >
                                {isLoggingIn && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Sign In
                            </Button>

                            </form>

                            <div className="text-center text-sm">
                                {"Don't have an account?"}{' '}
                                <Button
                                    type="button"
                                    variant="link"
                                    className="p-0 h-auto"
                                    onClick={() => setShowForm('signup')}
                                >
                                    Sign up
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                )}

                {showForm === 'signup' && (
                    <Card className="rounded-xl">
                        <CardHeader>
                            <CardTitle className="text-2xl font-bold">Create Account</CardTitle>
                            <CardDescription className="text-base">Sign up for a new account</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <form className="space-y-4" noValidate onSubmit={(event) => { event.preventDefault(); void handleRegister(); }}>
                            <div className="space-y-2">
                                <Label htmlFor="name">Full Name</Label>
                                <div className="relative">
                                    <UserIcon className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="name"
                                        autoComplete="name"
                                        type="text"
                                        placeholder="John Doe"
                                        className="pl-10"
                                        ref={registerNameRef}
                                    />
                                </div>
                                {errors.registerName && <p className="text-sm text-destructive">{errors.registerName}</p>}
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="register-email">Email</Label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="register-email"
                                        autoComplete="email"
                                        type="email"
                                        placeholder="your@email.com"
                                        className="pl-10"
                                        ref={registerEmailRef}
                                    />
                                </div>
                                {errors.registerEmail && <p className="text-sm text-destructive">{errors.registerEmail}</p>}
                            </div>


                            <div className="space-y-2">
                                <Label htmlFor="phone">Phone Number</Label>
                                <div className="relative">
                                    <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="phone"
                                        autoComplete="tel"
                                        type="tel"
                                        placeholder="+1 (555) 000-0000"
                                        className="pl-10"
                                        ref={registerPhoneRef}
                                    />
                                </div>
                                {errors.registerPhone && <p className="text-sm text-destructive">{errors.registerPhone}</p>}
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="register-password">Password</Label>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="register-password"
                                        autoComplete="new-password"
                                        type={showRegisterPassword ? 'text' : 'password'}
                                        placeholder="••••••••"
                                        className="px-10"
                                        ref={registerPasswordRef}
                                    />
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                                        onClick={() => setShowRegisterPassword((prev) => !prev)}
                                    >
                                        {showRegisterPassword ? (
                                            <EyeIcon className="h-4 w-4" aria-hidden="true" />
                                        ) : (
                                            <EyeOffIcon className="h-4 w-4" aria-hidden="true" />
                                        )}
                                        <span className="sr-only">{showRegisterPassword ? 'Hide password' : 'Show password'}</span>
                                    </Button>
                                </div>
                                {errors.registerPassword && <p className="text-sm text-destructive">{errors.registerPassword}</p>}
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="confirm-password">Confirm Password</Label>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="confirm-password"
                                        autoComplete="new-password"
                                        type={showConfirmPassword ? 'text' : 'password'}
                                        placeholder="••••••••"
                                        className="px-10"
                                        ref={registerConfirmPasswordRef}
                                    />
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                                    >
                                        {showConfirmPassword ? (
                                            <EyeIcon className="h-4 w-4" aria-hidden="true" />
                                        ) : (
                                            <EyeOffIcon className="h-4 w-4" aria-hidden="true" />
                                        )}
                                        <span className="sr-only">{showConfirmPassword ? 'Hide password' : 'Show password'}</span>
                                    </Button>
                                </div>
                                {errors.registerConfirmPassword && <p className="text-sm text-destructive">{errors.registerConfirmPassword}</p>}
                            </div>

                            <TurnstileWidget />

                            <Button
                                type="submit"
                                size="lg"
                                className="h-11 w-full text-base font-semibold"
                                disabled={isRegistering}
                            >
                                {isRegistering && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Create Account
                            </Button>

                            </form>

                            <div className="text-center text-sm">
                                Already have an account?{' '}
                                <Button
                                    type="button"
                                    variant="link"
                                    className="p-0 h-auto"
                                    onClick={() => setShowForm('login')}
                                >
                                    Sign in
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                )}

                {showForm === 'forgot' && (
                    <Card className="rounded-xl">
                        <CardHeader>
                            <CardTitle className="text-2xl font-bold">Reset Password</CardTitle>
                            <CardDescription className="text-base">
                                {searchParams.get('forgottoken')
                                    ? 'Enter your new password'
                                    : 'Enter your email to receive reset instructions'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">

                            <form className="space-y-4" noValidate onSubmit={(event) => { event.preventDefault(); void (searchParams.get('forgottoken') ? handleResetPassword() : handleForgotPassword()); }}>
                            {searchParams.get('forgottoken') ? (
                                <div className="space-y-2">
                                    <Label htmlFor="new-password">New Password</Label>
                                    <div className="relative">
                                        <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            id="new-password"
                                        autoComplete="new-password"
                                            type="password"
                                            placeholder="••••••••"
                                            className="pl-10"
                                            ref={resetPasswordRef}
                                        />
                                    </div>
                                    {errors.resetPassword && <p className="text-sm text-destructive">{errors.resetPassword}</p>}
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <Label htmlFor="forgot-email">Email</Label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            id="forgot-email"
                                        autoComplete="email"
                                            type="email"
                                            placeholder="your@email.com"
                                            className="pl-10"
                                            ref={forgotEmailRef}
                                        />
                                    </div>
                                    {errors.forgotEmail && <p className="text-sm text-destructive">{errors.forgotEmail}</p>}
                                </div>
                            )}

                            {!searchParams.get('forgottoken') && <TurnstileWidget />}

                            <Button
                                type="submit"
                                size="lg"
                                className="h-11 w-full text-base font-semibold"
                                disabled={isSendingReset || isResettingPassword}
                            >
                                {(isSendingReset || isResettingPassword) && (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                )}
                                {searchParams.get('forgottoken') ? 'Reset Password' : 'Send Reset Link'}
                            </Button>

                            </form>

                            <div className="text-center text-sm">
                                <Button
                                    type="button"
                                    variant="link"
                                    className="p-0 h-auto"
                                    onClick={() => setShowForm('login')}
                                >
                                    Back to login
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                )}

                {showForm === 'verify' && (
                    <Card className="rounded-xl">
                        <CardHeader>
                            <CardTitle className="text-2xl font-bold">Check Your Email</CardTitle>
                            <CardDescription className="text-base">We&apos;ve sent you a verification link</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex flex-col items-center justify-center py-6 text-center">
                                <CheckCircle2 className="h-16 w-16 text-green-600 mb-4" />
                                <p className="text-sm text-muted-foreground mb-4">
                                    Please check your email and click the verification link to activate your account.
                                </p>
                                <Button
                                    variant="outline"
                                    onClick={() => setShowForm('login')}
                                >
                                    Back to Login
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                )}
            </div>
            <Link href="/" className="mt-6 text-sm font-medium text-primary underline-offset-4 hover:underline">Back to TourBNT</Link>
            </div>
        </div>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin" />
            </div>
        }>
            <LoginPageContent />
        </Suspense>
    );
}
