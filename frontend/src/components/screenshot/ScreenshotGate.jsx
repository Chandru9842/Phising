import React, { useState, useEffect } from 'react';
import {
  Camera,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  AlertCircle,
  Info,
} from 'lucide-react';
import {
  subscribeToAuth,
  signInWithGoogle,
  signOutUser,
  getOrCreateUserAccess,
  markUserPaid,
} from '../../firebase';
import ScreenshotUploader from './ScreenshotUploader';

const PLACEHOLDER_RAZORPAY_KEY = 'rzp_test_xxxxxxxxxxxxx';

function getPriceInr() {
  const raw = Number(import.meta.env.VITE_SCREENSHOT_PRICE_INR);
  return Number.isFinite(raw) && raw >= 1 ? Math.round(raw) : 250;
}

function getRazorpayKeyId() {
  return (import.meta.env.VITE_RAZORPAY_KEY_ID || '').trim();
}

function parseFriendlyError(err, fallback) {
  if (!err) return fallback;
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('popup-closed-by-user')) {
    return 'Sign-in was cancelled. Please click "Continue with Google" to try again.';
  }
  if (msg.includes('popup-blocked')) {
    return 'Pop-up blocked by your browser. Please allow pop-ups for this site and try again.';
  }
  if (msg.includes('missing or insufficient permissions')) {
    return 'Unable to verify your account access right now. Please sign out and sign back in with a verified Google account.';
  }
  return fallback || msg;
}

export default function ScreenshotGate({ onScanComplete }) {
  const priceInr = getPriceInr();
  const razorpayKeyId = getRazorpayKeyId();
  const hasLiveKey =
    Boolean(razorpayKeyId) && razorpayKeyId !== PLACEHOLDER_RAZORPAY_KEY;

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState(null);
  const [access, setAccess] = useState(null);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [payError, setPayError] = useState(null);

  useEffect(() => {
    const unsubscribe = subscribeToAuth(async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError(null);
      setPayError(null);

      if (!firebaseUser) {
        setAccess(null);
        setLoadingAccess(false);
        setAuthReady(true);
        return;
      }

      setLoadingAccess(true);
      try {
        const record = await getOrCreateUserAccess(firebaseUser);
        setAccess(record);
      } catch (err) {
        console.error('Failed to load user access:', err);
        setAuthError(
          parseFriendlyError(
            err,
            'Could not load your account access status. Please try again.'
          )
        );
      } finally {
        setLoadingAccess(false);
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google sign-in error:', err);
      setAuthError(
        parseFriendlyError(err, 'Google Sign-In failed. Please try again.')
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    setPayError(null);
    try {
      await signOutUser();
    } catch (err) {
      console.error('Sign-out error:', err);
      setAuthError('Could not sign out. Please refresh the page.');
    }
  };

  const completeUnlock = async (paymentId) => {
    if (!user?.uid) return;
    setIsPaying(true);
    setPayError(null);
    try {
      const updated = await markUserPaid(user.uid, priceInr, paymentId);
      setAccess(updated);
    } catch (err) {
      console.error('Failed to persist paid status:', err);
      setPayError(
        parseFriendlyError(
          err,
          'Payment succeeded, but we could not update your unlock status. Please refresh or contact support.'
        )
      );
    } finally {
      setIsPaying(false);
    }
  };

  const handleUnlockClick = () => {
    if (!user) return;
    setPayError(null);

    if (hasLiveKey && typeof window !== 'undefined' && window.Razorpay) {
      try {
        const options = {
          key: razorpayKeyId,
          amount: priceInr * 100, // paise
          currency: 'INR',
          name: 'PhishShield',
          description: 'Lifetime Screenshot Threat Scanner Access',
          prefill: {
            name: user.displayName || '',
            email: user.email || '',
          },
          theme: {
            color: '#1D4ED8',
          },
          handler: async (response) => {
            const paymentId = response?.razorpay_payment_id;
            if (!paymentId) {
              setPayError('Payment ID was missing from Razorpay response.');
              return;
            }
            await completeUnlock(paymentId);
          },
          modal: {
            ondismiss: () => {
              setIsPaying(false);
            },
          },
        };
        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', (resp) => {
          setPayError(
            resp?.error?.description ||
              'Payment could not be completed. Please try again.'
          );
          setIsPaying(false);
        });
        setIsPaying(true);
        rzp.open();
      } catch (err) {
        console.error('Razorpay open error:', err);
        setPayError('Could not launch Razorpay checkout. Please try again.');
        setIsPaying(false);
      }
      return;
    }

    // Demo / test mode when VITE_RAZORPAY_KEY_ID is still the placeholder
    const demoPaymentId = `rzp_demo_${Date.now()}`;
    completeUnlock(demoPaymentId);
  };

  // Loading state while Firebase restores session / access doc
  if (!authReady || loadingAccess) {
    return (
      <div className="cyber-card p-10 flex flex-col items-center justify-center space-y-3 text-center">
        <Loader2 className="w-7 h-7 text-[#1D4ED8] animate-spin" />
        <p className="text-sm font-medium text-[#334155]">
          Checking Screenshot Scanner access...
        </p>
      </div>
    );
  }

  // STATE 1: Not logged in -> Continue with Google
  if (!user) {
    return (
      <div className="max-w-xl mx-auto cyber-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8]">
            <Camera className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-heading font-bold text-[#0F172A]">
              Screenshot Threat Scanner
            </h2>
            <p className="text-sm text-[#475569] leading-relaxed">
              Sign in with Google to check or unlock Screenshot Threat Scanner
              access. Your access is tied to your Google account so you never
              lose it.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] flex items-start space-x-3 text-xs text-[#065F46]">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
          <p className="leading-relaxed">
            <strong>Always Free:</strong> Overview, URL Scanner, SMS Scanner,
            and Scan History are 100% free with no login required.
          </p>
        </div>

        {authError && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-start space-x-2 text-xs text-[#991B1B]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
            <span>{authError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isSigningIn}
          className="w-full py-3 px-4 rounded-lg bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#0F172A] font-semibold text-sm flex items-center justify-center space-x-3 shadow-sm transition-colors disabled:opacity-60"
        >
          {isSigningIn ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#1D4ED8]" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              <span>Continue with Google</span>
            </>
          )}
        </button>
      </div>
    );
  }

  // STATE 2: Logged in, not paid -> ₹250 Razorpay Unlock
  if (!access?.is_paid) {
    return (
      <div className="max-w-xl mx-auto cyber-card p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4 gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[#64748B]">
              Signed in as
            </p>
            <p className="text-sm font-semibold text-[#0F172A] truncate">
              {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="cyber-btn-secondary text-xs px-3 py-1.5 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>

        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8] mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-heading font-bold text-[#0F172A]">
            Unlock Screenshot Threat Scanner
          </h2>
          <p className="text-sm text-[#475569] leading-relaxed">
            One-time payment saved permanently to your Google account. Scan
            suspicious banking screenshots safely anytime.
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#64748B]">
              One-time unlock
            </p>
            <p className="text-3xl font-heading font-bold text-[#0F172A] tabular-nums">
              ₹{priceInr}
            </p>
          </div>
          <ul className="space-y-1.5 text-xs text-[#334155]">
            <li className="flex items-center space-x-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span>Linked to {user.email}</span>
            </li>
            <li className="flex items-center space-x-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span>In-memory safe image validation</span>
            </li>
            <li className="flex items-center space-x-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span>No subscription or renewal fees</span>
            </li>
          </ul>
        </div>

        {!hasLiveKey && (
          <div className="p-3.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] flex items-start space-x-2.5 text-xs text-[#92400E]">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
            <p className="leading-relaxed">
              <strong>Test Mode Active:</strong> Razorpay key is currently a
              placeholder in <code>.env</code>. Clicking below simulates a
              completed unlock (no real charge) so you can verify account
              persistence right away.
            </p>
          </div>
        )}

        {(authError || payError) && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-start space-x-2 text-xs text-[#991B1B]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
            <span>{payError || authError}</span>
          </div>
        )}

        <p className="text-xs text-center font-medium text-[#475569]">
          {`One-time payment (₹${priceInr}). Non-refundable once processed.`}
        </p>

        <button
          type="button"
          onClick={handleUnlockClick}
          disabled={isPaying}
          className="cyber-btn-primary w-full py-3.5 text-sm font-semibold flex items-center justify-center space-x-2 disabled:opacity-60"
        >
          {isPaying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Processing...</span>
            </>
          ) : (
            <>
              <CreditCard className="w-4 h-4" />
              <span>
                {hasLiveKey
                  ? `Unlock Screenshot Scanner — ₹${priceInr}`
                  : `Unlock Screenshot Scanner — ₹${priceInr} (Test Mode)`}
              </span>
            </>
          )}
        </button>

        <p className="text-[11px] text-center text-[#64748B]">
          Overview, URL Scanner, SMS Scanner, and Scan History remain 100% free
          for everyone.
        </p>
      </div>
    );
  }

  // STATE 3: Paid -> Unlock Screenshot Threat Scanner upload box
  return (
    <div className="space-y-4">
      <div className="px-4 py-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center space-x-2 text-[#065F46] min-w-0">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669]" />
          <span className="truncate">
            <strong>Screenshot Scanner Unlocked</strong> for{' '}
            <span className="font-mono">{user.email}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center space-x-1.5 text-[#065F46] hover:text-[#0F172A] font-medium self-start sm:self-auto shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </div>

      <ScreenshotUploader onScanComplete={onScanComplete} />
    </div>
  );
}
