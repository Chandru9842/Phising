import React from 'react';
import { ShieldAlert, Lock, FileText, ExternalLink } from 'lucide-react';

export default function PrivacyDisclaimerView() {
  return (
    <div className="space-y-6">
      <div className="p-6 rounded-lg bg-white border border-[#E2E8F0] shadow-sm space-y-5">
        <div className="flex items-center space-x-2.5 border-b border-[#E2E8F0] pb-4">
          <div className="p-2 rounded-md bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg font-heading font-bold text-[#0F172A]">
              Privacy Policy & Disclaimer
            </h2>
            <p className="text-xs text-[#64748B] font-mono">
              Independent Open-Source Phishing Defense Notice
            </p>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] flex items-start space-x-3">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm leading-relaxed">
            <p className="font-semibold">Independent Project Disclaimer</p>
            <p>
              PhishShield is an independent open-source project and is not affiliated with, endorsed by, or officially connected to the Reserve Bank of India (RBI), SBI, HDFC Bank, ICICI Bank, Axis Bank, PNB, or any other financial institution listed in this project.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="flex items-center space-x-2 text-[#0F172A]">
              <Lock className="w-4 h-4 text-[#065F46]" />
              <h3 className="text-sm font-semibold">Privacy & Data Handling</h3>
            </div>
            <p className="text-[13px] text-[#475569] leading-relaxed">
              URL and SMS scans are evaluated statically without visiting, resolving, or executing submitted links. Do not paste sensitive secrets such as passwords, OTPs, ATM PINs, card numbers, or Aadhaar numbers.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="flex items-center space-x-2 text-[#0F172A]">
              <ExternalLink className="w-4 h-4 text-[#1D4ED8]" />
              <h3 className="text-sm font-semibold">Official Cybercrime Reporting</h3>
            </div>
            <p className="text-[13px] text-[#475569] leading-relaxed">
              If you suspect financial fraud or unauthorized transactions, call the National Cyber Crime Helpline immediately or file a formal report online.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href="tel:1930"
                className="inline-flex items-center space-x-1.5 text-xs font-mono px-2.5 py-1.5 rounded bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] hover:bg-[#FEE2E2]"
              >
                <span>Call 1930 Helpline</span>
              </a>
              <a
                href="https://cybercrime.gov.in"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center space-x-1.5 text-xs font-mono px-2.5 py-1.5 rounded bg-white text-[#1D4ED8] border border-[#BFDBFE] hover:bg-[#EFF6FF]"
              >
                <span>cybercrime.gov.in</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
