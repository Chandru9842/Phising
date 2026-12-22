import React, { useState, useEffect, useCallback } from 'react';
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
  RefreshCw,
} from 'lucide-react';
import {
  subscribeToAuth,
  signInWithGoogle,
  signOutUser,
  isFirebaseConfigured,
  missingFirebaseEnvVars,
} from '../../firebase';
import { apiService } from '../../services/api';
import ScreenshotUploader from './ScreenshotUploader';

const PLACEHOLDER_KEY_PATTERN = /^(rzp_test_x+|your_.*|placeholder.*)$/i;
const UNLOCK_CACHE_PREFIX = 'phishshield_unlock_cache_';

function writeUnlockCache(uid, unlocked) {
  if (!uid || typeof window === 'undefined' || !window.localStorage) return;
  try {
    const key = `${UNLOCK_CACHE_PREFIX}${uid}`;
    if (unlocked) {
      window.localStorage.setItem(
        key,
        JSON.stringify({ unlocked: true, checkedAt: Date.now() })
      );
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function clearUnlockCache(uid) {
  if (!uid || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(`${UNLOCK_CACHE_PREFIX}${uid}`);
  } catch {
    // Ignore storage errors
  }
}

function getDisplayPriceInr() {
  const raw = Number(import.meta.env.VITE_PAYMENT_AMOUNT_INR);
  return Number.isFinite(raw) && raw >= 1 ? Math.round(raw) : 250;
}

function getRazorpayKeyId() {
  return (import.meta.env.VITE_RAZORPAY_KEY_ID || '').trim();
}

function isConfiguredKey(key) {
  return Boolean(key) && !PLACEHOLDER_KEY_PATTERN.test(key);
}

function parseFriendlyError(err, fallback) {
  if (!err) return fallback;
  const serverDetail = err?.response?.data?.detail || err?.response?.data?.message;
  if (typeof serverDetail === 'string' && serverDetail.trim()) {
    return serverDetail.trim();
  }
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
  if (msg.includes('Network Error')) {
    return 'Unable to reach the payment server right now. Please wait a moment and try again.';
  }
  return fallback || msg;
}

export default function ScreenshotGate({ onScanComplete }) {
  const defaultPriceInr = getDisplayPriceInr();
  const envRazorpayKeyId = getRazorpayKeyId();
  const hasConfiguredEnvKey = isConfiguredKey(envRazorpayKeyId);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState(null);
  const [access, setAccess] = useState(null);
  const [displayPriceInr, setDisplayPriceInr] = useState(defaultPriceInr);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [paymentStatusText, setPaymentStatusText] = useState('');
  const [authError, setAuthError] = useState(null);
  const [statusCheckError, setStatusCheckError] = useState(null);
  const [payError, setPayError] = useState(null);

  const fetchUnlockStatus = useCallback(async (firebaseUser, isActive = () => true) => {
    if (!firebaseUser?.uid) {
      if (isActive()) {
        setAccess(null);
        setStatusCheckError(null);
        setLoadingAccess(false);
        setAuthReady(true);
      }
      return;
    }

    if (isActive()) {
      setLoadingAccess(true);
      setStatusCheckError(null);
    }

    try {
      if (typeof firebaseUser.getIdToken !== 'function') {
        throw new Error('Sign-in token is unavailable. Please sign out and sign back in.');
      }

      const token = await firebaseUser.getIdToken();
      if (!token) {
        throw new Error('Could not retrieve your sign-in session. Please sign in again.');
      }

      let statusRes;
      try {
        statusRes = await apiService.getPaymentStatus(token);
      } catch (err) {
        if (err?.response?.status === 401) {
          const refreshedToken = await firebaseUser.getIdToken(true);
          if (refreshedToken && refreshedToken !== token) {
            statusRes = await apiService.getPaymentStatus(refreshedToken);
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }

      const unlocked = statusRes?.is_paid === true || statusRes?.unlocked === true;
      writeUnlockCache(firebaseUser.uid, unlocked);

      if (isActive()) {
        setAccess({
          uid: firebaseUser.uid,
          email: (firebaseUser.email || '').trim().toLowerCase(),
          unlocked,
          is_paid: unlocked,
        });
        setStatusCheckError(null);
      }
    } catch (err) {
      console.error('Failed to verify payment status:', err);
      if (isActive()) {
        setAccess(null);
        setStatusCheckError(
          parseFriendlyError(
            err,
            'Could not verify your Screenshot Scanner access right now. Please retry before paying.'
          )
        );
      }
    } finally {
      if (isActive()) {
        setLoadingAccess(false);
        setAuthReady(true);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiService
      .getPaymentConfig()
      .then((cfg) => {
        if (!active) return;
        const apiInr = Number(cfg?.amount_inr);
        const paise = Number(cfg?.amount_paise);
        const resolved =
          Number.isFinite(apiInr) && apiInr >= 1
            ? Math.floor(apiInr)
            : Number.isFinite(paise) && paise >= 100
              ? Math.floor(paise / 100)
              : null;
        if (resolved !== null) {
          setDisplayPriceInr(resolved);
        }
      })
      .catch(() => {
        // Fallback cleanly to default price while backend wakes up or is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    let latestRequestId = 0;

    const unsubscribe = subscribeToAuth(async (firebaseUser) => {
      const requestId = ++latestRequestId;
      const isCurrent = () => active && requestId === latestRequestId;

      setUser(firebaseUser);
      setAuthError(null);
      setPayError(null);
      setStatusCheckError(null);

      if (!firebaseUser) {
        setAccess(null);
        setLoadingAccess(false);
        setAuthReady(true);
        return;
      }

      await fetchUnlockStatus(firebaseUser, isCurrent);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [fetchUnlockStatus]);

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
    setStatusCheckError(null);
    if (user?.uid) {
      clearUnlockCache(user.uid);
    }
    try {
      await signOutUser();
    } catch (err) {
      console.error('Sign-out error:', err);
      setAuthError('Could not sign out. Please refresh the page.');
    }
  };

  const handleUnlockClick = async () => {
    if (!user?.uid) return;
    setPayError(null);

    if (!hasConfiguredEnvKey) {
      setPayError(
        'Payment gateway is not configured yet. Please set VITE_RAZORPAY_KEY_ID and try again.'
      );
      return;
    }

    if (typeof window === 'undefined' || !window.Razorpay) {
      setPayError(
        'Razorpay Checkout could not load. Please check your internet connection or disable script blockers, then refresh the page.'
      );
      return;
    }

    setIsPaying(true);
    setPaymentStatusText('Creating secure order...');

    const getFreshIdToken = async () => {
      if (typeof user.getIdToken !== 'function') {
        throw new Error('Sign-in token is unavailable. Please sign out and sign back in.');
      }
      const token = await user.getIdToken(true);
      if (!token) {
        throw new Error('Could not refresh your sign-in session. Please sign in again.');
      }
      return token;
    };

    const callWithTokenRetry = async (requestFn) => {
      const token = await getFreshIdToken();
      try {
        return await requestFn(token);
      } catch (err) {
        if (err?.response?.status === 401) {
          const refreshedToken = await getFreshIdToken();
          if (refreshedToken && refreshedToken !== token) {
            return await requestFn(refreshedToken);
          }
        }
        throw err;
      }
    };

    let order;
    try {
      order = await callWithTokenRetry((token) =>
        apiService.createPaymentOrder(
          { uid: user.uid, email: user.email || '' },
          token
        )
      );
    } catch (err) {
      console.error('Failed to create Razorpay order:', err);
      setPayError(
        parseFriendlyError(
          err,
          'Could not initiate payment order. Please try again.'
        )
      );
      setIsPaying(false);
      setPaymentStatusText('');
      return;
    }

    const checkoutKeyId = (order?.key_id || envRazorpayKeyId || '').trim();
    if (!order?.order_id || !order?.amount || !isConfiguredKey(checkoutKeyId)) {
      setPayError(
        'Received an incomplete payment order from the server. Please try again or contact support.'
      );
      setIsPaying(false);
      setPaymentStatusText('');
      return;
    }

    const liveInr = Math.round(Number(order.amount) / 100);
    if (Number.isFinite(liveInr) && liveInr >= 1) {
      setDisplayPriceInr(liveInr);
    }

    try {
      const options = {
        key: checkoutKeyId,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency || 'INR',
        name: 'PhishShield',
        description: 'Screenshot Threat Scanner — One-time unlock',
        prefill: {
          name: user.displayName || '',
          email: user.email || '',
        },
        theme: {
          color: '#0B57D0',
        },
        handler: async (response) => {
          const razorpayOrderId = response?.razorpay_order_id || order.order_id;
          const razorpayPaymentId = response?.razorpay_payment_id;
          const razorpaySignature = response?.razorpay_signature;

          if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
            setPayError(
              'Payment response was incomplete and could not be verified. If money was deducted, please email phishshield.support@gmail.com with your payment details.'
            );
            setIsPaying(false);
            setPaymentStatusText('');
            return;
          }

          setIsPaying(true);
          setPaymentStatusText('Verifying payment...');
          try {
            const verification = await callWithTokenRetry((token) =>
              apiService.verifyPayment(
                {
                  uid: user.uid,
                  razorpay_order_id: razorpayOrderId,
                  razorpay_payment_id: razorpayPaymentId,
                  razorpay_signature: razorpaySignature,
                },
                token
              )
            );

            if (verification?.unlocked === true || verification?.is_paid === true) {
              writeUnlockCache(user.uid, true);
              setAccess((prev) => ({
                ...(prev || {
                  uid: user.uid,
                  email: (user.email || '').trim().toLowerCase(),
                }),
                unlocked: true,
                is_paid: true,
                razorpay_order_id: razorpayOrderId,
                razorpay_payment_id: razorpayPaymentId,
              }));
              setStatusCheckError(null);
              setPayError(null);
            } else {
              setPayError(
                'Payment verification was rejected by the server. Access has not been unlocked.'
              );
            }
          } catch (verifyErr) {
            console.error('Payment verification failed:', verifyErr);
            setPayError(
              parseFriendlyError(
                verifyErr,
                'Payment verification failed. If money was deducted, please contact phishshield.support@gmail.com with your Razorpay Payment ID.'
              )
            );
          } finally {
            setIsPaying(false);
            setPaymentStatusText('');
          }
        },
        modal: {
          ondismiss: () => {
            setIsPaying(false);
            setPaymentStatusText('');
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        setPayError(
          resp?.error?.description ||
            'Payment could not be completed. No unlock was applied—please try again.'
        );
        setIsPaying(false);
        setPaymentStatusText('');
      });
      setPaymentStatusText('Awaiting payment...');
      rzp.open();
    } catch (err) {
      console.error('Razorpay open error:', err);
      setPayError('Could not launch Razorpay Checkout. Please try again.');
      setIsPaying(false);
      setPaymentStatusText('');
    }
  };

  // Loading state while Firebase restores session / access doc
  if (!authReady || loadingAccess) {
    return (
      <div className="cyber-card p-10 flex flex-col items-center justify-center space-y-3 text-center">
        <Loader2 className="w-7 h-7 text-accent animate-spin" />
        <p className="text-sm font-medium text-ink-secondary">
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
          <div className="w-12 h-12 rounded-lg bg-accent-subtle border border-[var(--accent-border)] flex items-center justify-center text-accent">
            <Camera className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-heading font-bold text-ink-primary">
              Screenshot Threat Scanner
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Sign in with Google to check or unlock Screenshot Threat Scanner
              access. Your access is tied to your Google account so you never
              lose it.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-verdict-safeBg border border-verdict-safeBorder flex items-start space-x-3 text-xs text-verdict-safeText">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-verdict-safe" />
          <p className="leading-relaxed">
            <strong>Always Free:</strong> Overview, URL Scanner, SMS Scanner,
            and Scan History are 100% free with no login required.
          </p>
        </div>

        {!isFirebaseConfigured && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-verdict-warnBg border border-verdict-warnBorder flex items-start space-x-2.5 text-xs text-verdict-warnText"
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-verdict-warn" />
            <p className="leading-relaxed">
              <strong>Sign-in not configured:</strong> Missing environment variables:{' '}
              <code className="font-mono">{missingFirebaseEnvVars.join(', ')}</code>.
            </p>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder flex items-start space-x-2 text-xs text-verdict-dangerText"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-verdict-danger" />
            <span>{authError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isSigningIn || !isFirebaseConfigured}
          className="w-full py-3 px-4 rounded-lg bg-surface hover:bg-surface-subtle border border-line-strong text-ink-primary font-semibold text-sm flex items-center justify-center space-x-3 transition-colors disabled:opacity-60"
        >
          {isSigningIn ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-accent" />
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

  const isUnlocked = access?.unlocked === true || access?.is_paid === true;

  // STATE 2A: Signed in, but server status check failed -> Offer retry before showing payment wall
  if (statusCheckError && !isUnlocked) {
    return (
      <div className="max-w-xl mx-auto cyber-card p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between border-b border-line pb-4 gap-3">
          <div className="min-w-0">
            <p className="text-xs text-ink-muted">Signed in as</p>
            <p className="text-sm font-semibold text-ink-primary truncate">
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

        <div
          role="alert"
          className="p-4 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder flex items-start space-x-2.5 text-xs text-verdict-dangerText"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-verdict-danger" />
          <p className="leading-relaxed">{statusCheckError}</p>
        </div>

        <p className="text-xs text-ink-secondary leading-relaxed">
          If you have already unlocked Screenshot Threat Scanner with this Google
          account, please retry so we can confirm your access from the server
          before showing checkout.
        </p>

        <button
          type="button"
          onClick={() => fetchUnlockStatus(user)}
          className="cyber-btn-primary w-full py-3 text-sm font-semibold flex items-center justify-center space-x-2"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Retry Access Check</span>
        </button>
      </div>
    );
  }

  // STATE 2: Logged in, not paid -> Razorpay Checkout Unlock
  if (!isUnlocked) {
    return (
      <div className="max-w-xl mx-auto cyber-card p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-line pb-4 gap-3">
          <div className="min-w-0">
            <p className="text-xs text-ink-muted">Signed in as</p>
            <p className="text-sm font-semibold text-ink-primary truncate">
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
          <div className="w-12 h-12 rounded-lg bg-accent-subtle border border-[var(--accent-border)] flex items-center justify-center text-accent mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-heading font-bold text-ink-primary">
            Unlock Screenshot Threat Scanner
          </h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            One-time payment saved permanently to your Google account. Scan
            suspicious banking screenshots safely anytime.
          </p>
        </div>

        <div className="p-5 rounded-lg bg-surface-subtle border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-ink-muted">
              One-time unlock
            </p>
            <p className="text-3xl font-heading font-bold text-ink-primary tabular-nums">
              ₹{displayPriceInr}
            </p>
          </div>
          <ul className="list-none p-0 m-0 space-y-1.5 text-xs text-ink-secondary">
            <li className="flex items-center space-x-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-verdict-safe shrink-0" />
              <span>Linked to {user.email}</span>
            </li>
            <li className="flex items-center space-x-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-verdict-safe shrink-0" />
              <span>In-memory safe image validation</span>
            </li>
            <li className="flex items-center space-x-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-verdict-safe shrink-0" />
              <span>No subscription or renewal fees</span>
            </li>
          </ul>
        </div>

        {!hasConfiguredEnvKey && (
          <div className="p-3.5 rounded-lg bg-verdict-warnBg border border-verdict-warnBorder flex items-start space-x-2.5 text-xs text-verdict-warnText">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-verdict-warn" />
            <p className="leading-relaxed">
              <strong>Checkout unavailable:</strong> Configure{' '}
              <code className="font-mono">VITE_RAZORPAY_KEY_ID</code> on the
              frontend and Razorpay credentials on the backend to enable live
              unlock payments.
            </p>
          </div>
        )}

        {(authError || payError) && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-verdict-dangerBg border border-verdict-dangerBorder flex items-start space-x-2 text-xs text-verdict-dangerText"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-verdict-danger" />
            <span>{payError || authError}</span>
          </div>
        )}

        <p className="text-xs text-center font-medium text-ink-secondary">
          {`One-time payment (₹${displayPriceInr}). Non-refundable once processed.`}
        </p>

        <button
          type="button"
          onClick={handleUnlockClick}
          disabled={isPaying || !hasConfiguredEnvKey}
          className="cyber-btn-primary w-full py-3.5 text-sm font-semibold flex items-center justify-center space-x-2 disabled:opacity-60"
        >
          {isPaying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{paymentStatusText || 'Processing...'}</span>
            </>
          ) : (
            <>
              <CreditCard className="w-4 h-4" />
              <span>{`Unlock Screenshot Scanner — ₹${displayPriceInr}`}</span>
            </>
          )}
        </button>

        <p className="text-[11px] text-center text-ink-muted">
          Overview, URL Scanner, SMS Scanner, and Scan History remain 100% free
          for everyone.
        </p>
      </div>
    );
  }

  // STATE 3: Paid -> Unlock Screenshot Threat Scanner upload box
  return (
    <div className="space-y-4">
      <div className="px-4 py-3 rounded-lg bg-verdict-safeBg border border-verdict-safeBorder flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center space-x-2 text-verdict-safeText min-w-0">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-verdict-safe" />
          <span className="truncate">
            <strong>Screenshot Scanner Unlocked</strong> for{' '}
            <span className="font-mono">{user.email}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center space-x-1.5 text-verdict-safeText hover:text-ink-primary font-medium self-start sm:self-auto shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </div>

      <ScreenshotUploader onScanComplete={onScanComplete} user={user} />
    </div>
  );
}
