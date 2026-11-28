import { useState, type ReactNode } from "react";
import { X } from "lucide-react";

interface AuthLayoutProps {
  children: ReactNode;
}

const FOOTER_LINKS = [
  "Journal",
  "Terms of Use",
  "Privacy",
  "Optimal Settings",
  "Cookie Policy",
  "Manage Cookies",
  "Downloads",
];

export function AuthLayout({ children }: AuthLayoutProps) {
  const [showCookieBanner, setShowCookieBanner] = useState(true);

  return (
    <div className="relative min-h-screen flex flex-col justify-between bg-[#082558] text-white overflow-x-hidden font-sans">
      {/* Geometric Diagonal Background Planes */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0 bg-[#0d3373]"
          style={{ clipPath: "polygon(58% 0, 100% 0, 100% 100%, 24% 100%)" }}
        />
        <div
          className="absolute inset-0 bg-[#12418f]/75"
          style={{ clipPath: "polygon(82% 0, 100% 0, 100% 100%, 48% 100%)" }}
        />
      </div>

      {/* Top Amber Cookie Consent Banner */}
      {showCookieBanner && (
        <header className="relative z-20 w-full bg-[#f5a800] text-[#111827] px-4 py-3 shadow-sm">
          <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              {/* Left Watermark Logo */}
              <div className="hidden sm:flex items-baseline select-none text-lg tracking-tight">
                <span className="font-bold text-[#1e293b]">NETX</span>
                <span className="font-light text-[#d98a00] ml-0.5">360</span>
                <sup className="text-[10px] font-bold text-[#d98a00]">+</sup>
              </div>

              <div className="text-[12px] leading-snug">
                <p className="font-bold text-[#111827]">Your Privacy</p>
                <p className="text-[#1f2937]">
                  We use cookies to improve your experience on our websites. By continuing you are giving consent to cookies being used.{" "}
                  <a href="#cookie-notice" className="text-[#1d4ed8] hover:underline font-medium">
                    Cookie Notice.
                  </a>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCookieBanner(false)}
              aria-label="Close privacy banner"
              className="p-1 text-[#1f2937] hover:text-black transition-colors"
            >
              <X className="h-4 w-4 stroke-[2.25]" />
            </button>
          </div>
        </header>
      )}

      {/* Centered Login Card Slot */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-12">
        {children}
      </main>

      {/* Bottom Legal & Regulatory Footer */}
      <footer className="relative z-10 w-full px-6 pb-5 pt-4 text-[10px] leading-[1.45] text-white/85">
        <div className="max-w-[1440px] mx-auto space-y-2.5">
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {FOOTER_LINKS.map((label) => (
              <a
                key={label}
                href={label === "Journal" ? "/blog" : `#${label.toLowerCase().replace(/\s+/g, "-")}`}
                className="hover:underline text-white/95"
              >
                {label}
              </a>
            ))}
          </nav>

          <p className="text-white/80">
            Brokerage services provided by Pershing LLC, Member FINRA, NYSE, SIPC and Pershing Advisor Solutions LLC, Member FINRA, SIPC. Bank custody services provided by BNY Mellon, National Association, Member FDIC. Pershing LLC, Pershing Advisor Solutions LLC and BNY Mellon, National Association are subsidiaries of The Bank of New York Mellon Corporation. Pershing LLC, Pershing Advisor Solutions LLC and BNY Mellon, National Association Bank Custody Solutions do not provide investment, legal or tax advice. Investing involves risk, including the possible loss of principal invested. Past performance is no guarantee of future results. Affiliated investment advisory services, if offered, are provided by BNY Mellon Advisors, Inc., an investment adviser registered in the United States under the Investment Advisers Act of 1940. Technology services provided by Pershing X, Inc. BNY, BNY Pershing, BNY Mellon and Bank of New York Mellon are the corporate brands of The Bank of New York Mellon Corporation and may be used to reference the corporation as a whole and/or its various subsidiaries generally.
          </p>

          <p className="font-bold tracking-wide text-white uppercase">
            INVESTMENT PRODUCTS ARE NOT INSURED BY FDIC, ARE NOT DEPOSITS AND MAY LOSE VALUE.
          </p>
        </div>
      </footer>
    </div>
  );
}