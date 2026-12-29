import React from 'react';
import {
  ShieldAlert,
  Lock,
  FileText,
  ExternalLink,
  Scale,
  RotateCcw,
  Mail
} from 'lucide-react';

const SECTIONS = [
  { id: 'privacy', label: 'Privacy & Disclaimer', icon: FileText },
  { id: 'terms', label: 'Terms', icon: Scale },
  { id: 'refund', label: 'Refund Policy', icon: RotateCcw },
  { id: 'contact', label: 'Contact', icon: Mail },
];

export default function PrivacyDisclaimerView({ section = 'privacy', onChangeSection }) {
  const activeSection = section || 'privacy';

  return (
    <div className="space-y-6">
      <div className="p-4 sm:p-6 rounded-lg bg-surface border border-line space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-md bg-accent-subtle text-accent border border-[var(--accent-border)]">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-lg font-heading font-bold text-ink-primary">
                Policies & Information
              </h2>
              <p className="text-xs text-ink-muted">
                Privacy, terms, refund policy, and support details for PhishShield.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SECTIONS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeSection && onChangeSection(item.id)}
                  className={`inline-flex items-center space-x-1.5 px-3 py-2 sm:py-1.5 rounded-md text-xs font-medium border transition-colors ${
                    isActive
                      ? 'bg-accent-subtle text-accent border-[var(--accent-border)]'
                      : 'bg-surface text-ink-secondary border-line hover:bg-surface-muted hover:text-ink-primary'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* PRIVACY & DISCLAIMER */}
        {activeSection === 'privacy' && (
          <div className="space-y-4">
            <div className="p-4 rounded-md bg-verdict-warnBg border border-verdict-warnBorder text-verdict-warnText flex items-start space-x-3">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-verdict-warn" />
              <div className="space-y-1 text-sm leading-relaxed">
                <p className="font-semibold">Independent Project Disclaimer</p>
                <p>
                  PhishShield is an independent open-source project and is not affiliated with, endorsed by, or officially connected to the Reserve Bank of India (RBI), SBI, HDFC Bank, ICICI Bank, Axis Bank, PNB, or any other financial institution listed in this project.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-md bg-surface-subtle border border-line space-y-2">
                <div className="flex items-center space-x-2 text-ink-primary">
                  <Lock className="w-4 h-4 text-verdict-safe" />
                  <h3 className="text-sm font-semibold">Privacy & Data Handling</h3>
                </div>
                <p className="text-[13px] text-ink-secondary leading-relaxed">
                  URL and SMS scans are evaluated statically without visiting, resolving, or executing submitted links. When you sign in with Google for the Screenshot Threat Scanner, only your account UID, email, display name, and unlock status are stored to preserve your access. Do not submit passwords, OTPs, ATM PINs, card numbers, or Aadhaar numbers.
                </p>
              </div>

              <div className="p-4 rounded-md bg-surface-subtle border border-line space-y-2">
                <div className="flex items-center space-x-2 text-ink-primary">
                  <ExternalLink className="w-4 h-4 text-accent" />
                  <h3 className="text-sm font-semibold">Official Cybercrime Reporting</h3>
                </div>
                <p className="text-[13px] text-ink-secondary leading-relaxed">
                  If you suspect financial fraud or unauthorized transactions, call the National Cyber Crime Helpline immediately or file a formal report online.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href="tel:1930"
                    className="inline-flex items-center space-x-1.5 text-xs font-mono px-2.5 py-1.5 rounded bg-verdict-dangerBg text-verdict-dangerText border border-verdict-dangerBorder hover:opacity-90 transition-opacity"
                  >
                    <span>Call 1930 Helpline</span>
                  </a>
                  <a
                    href="https://cybercrime.gov.in"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center space-x-1.5 text-xs font-mono px-2.5 py-1.5 rounded bg-surface text-accent border border-[var(--accent-border)] hover:bg-accent-subtle transition-colors"
                  >
                    <span>cybercrime.gov.in</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TERMS OF SERVICE */}
        {activeSection === 'terms' && (
          <div className="space-y-4 text-[13.5px] text-ink-secondary leading-relaxed">
            <h3 className="text-base font-heading font-bold text-ink-primary">
              Terms of Service
            </h3>
            <p>
              PhishShield provides informational risk assessments to help users spot suspected phishing links, scam SMS messages, and suspicious screenshots targeting Indian banking customers.
            </p>
            <ul className="list-disc list-inside space-y-2">
              <li>
                <strong className="text-ink-primary">Advisory Use Only:</strong> Scan verdicts are automated indicators and do not guarantee that a website or message is safe or fraudulent. Always verify directly with your bank&apos;s official website or helpline.
              </li>
              <li>
                <strong className="text-ink-primary">Acceptable Use:</strong> You agree not to misuse, overload, reverse-engineer, or submit illegal or harmful content to the service.
              </li>
              <li>
                <strong className="text-ink-primary">Account & Paid Access:</strong> Overview, URL Scanner, SMS Scanner, and Scan History are free with no login required. Screenshot Threat Scanner access is tied to the Google account used at purchase.
              </li>
              <li>
                <strong className="text-ink-primary">Limitation of Liability:</strong> PhishShield is provided &ldquo;as is&rdquo; without warranties of any kind. We are not liable for any direct or indirect loss arising from reliance on scan results.
              </li>
            </ul>
          </div>
        )}

        {/* REFUND POLICY */}
        {activeSection === 'refund' && (
          <div className="space-y-4 text-[13.5px] text-ink-secondary leading-relaxed">
            <div className="space-y-1">
              <h3 className="text-base font-heading font-bold text-ink-primary">
                Refund & Cancellation Policy
              </h3>
              <p className="text-xs font-mono text-ink-muted">
                Last updated: December 21, 2026
              </p>
            </div>

            <p>
              Thank you for using <strong className="text-ink-primary">PhishShield</strong>.
            </p>

            <div className="space-y-1.5">
              <h4 className="text-sm font-semibold text-ink-primary">
                One-Time Payment & No Refunds
              </h4>
              <p>
                Payments made for the Screenshot Threat Scanner are one-time, non-refundable, and non-transferable. Once a payment is completed and access/scan is delivered, we do not offer cancellations, returns, or refunds.
              </p>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-sm font-semibold text-ink-primary">
                Free Verification Available
              </h4>
              <p>
                Users can test the core URL Scanner, SMS Scanner, and RBI Bank Registry free of charge before purchasing a Screenshot Threat Scanner scan.
              </p>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-sm font-semibold text-ink-primary">
                Duplicate or Failed Transactions
              </h4>
              <p>
                If an amount is deducted from your bank account or UPI due to a technical failure and the payment is not captured, it is generally auto-refunded by Razorpay / your bank within 5–7 working days.
              </p>
              <p>
                If you were charged twice or your payment was successfully captured without unlocking the Screenshot Threat Scanner, please email us with your Razorpay Payment ID within 48 hours so we can verify and manually enable access or resolve the duplicate charge.
              </p>
            </div>

            <div className="p-4 rounded-md bg-surface-subtle border border-line space-y-1.5">
              <h4 className="text-sm font-semibold text-ink-primary">
                Contact Support
              </h4>
              <p className="text-[13px]">For payment-related issues, reach out to:</p>
              <p className="text-[13px]">
                <strong className="text-ink-primary">Support:</strong> PhishShield Support
              </p>
              <p className="text-[13px]">
                <strong className="text-ink-primary">Email:</strong>{' '}
                <a
                  href="mailto:phishshield.support@gmail.com"
                  className="font-semibold text-accent hover:underline break-all"
                >
                  phishshield.support@gmail.com
                </a>
              </p>
            </div>
          </div>
        )}

        {/* CONTACT */}
        {activeSection === 'contact' && (
          <div className="space-y-4 text-[13.5px] text-ink-secondary leading-relaxed">
            <h3 className="text-base font-heading font-bold text-ink-primary">
              Contact & Support
            </h3>
            <p>
              For payment-related issues, billing support, bug reports, or bank-domain corrections, reach out using the details below. Please include your registered Google email and Razorpay Payment ID for payment-related inquiries.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-md bg-surface-subtle border border-line space-y-1.5">
                <p className="text-xs font-medium text-ink-muted">Support details</p>
                <p className="text-sm font-semibold text-ink-primary">PhishShield Support</p>
                <a
                  href="mailto:phishshield.support@gmail.com"
                  className="text-sm font-semibold text-accent hover:underline break-all block"
                >
                  phishshield.support@gmail.com
                </a>
                <p className="text-xs text-ink-muted">Typical response time: 1–2 business days</p>
              </div>
              <div className="p-4 rounded-md bg-surface-subtle border border-line space-y-1">
                <p className="text-xs font-medium text-ink-muted">Report cyber fraud (India)</p>
                <p className="text-sm font-semibold text-ink-primary">Helpline 1930</p>
                <a
                  href="https://cybercrime.gov.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1 text-xs font-medium text-accent hover:underline"
                >
                  <span>cybercrime.gov.in</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
