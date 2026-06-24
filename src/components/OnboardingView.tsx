import iconUrl from "../assets/app-icon.png";

interface Props {
  onDismiss: () => void;
}

export function OnboardingView({ onDismiss }: Props) {
  return (
    <div className="onboarding-backdrop">
      <div className="onboarding">
        <img src={iconUrl} alt="Tax Snap (UK) icon" className="onboarding__icon" />
        <h1 className="onboarding__title">Tax Snap (UK)</h1>
        <p className="onboarding__tagline">
          Offline UK tax reference — Acts, HMRC Manuals, and Rates.
        </p>

        <ul className="onboarding__features">
          <li className="onboarding__feature">
            <span className="onboarding__feature-icon">⌕</span>
            <span className="onboarding__feature-text">
              <strong>Search</strong> — 10,920 Act sections (FTS5 full-text)
              plus 16,470 HMRC manual pages
            </span>
          </li>
          <li className="onboarding__feature">
            <span className="onboarding__feature-icon">%</span>
            <span className="onboarding__feature-text">
              <strong>Rates</strong> — Tax thresholds from 2017-18 to 2026-27
              across Income Tax, NIC, CGT, IHT, ISA, Pension, SDLT, and VAT
            </span>
          </li>
          <li className="onboarding__feature">
            <span className="onboarding__feature-icon">📖</span>
            <span className="onboarding__feature-text">
              <strong>Manuals</strong> — Browse all 10 HMRC manuals (BIM, EIM,
              CG, IHTM, CFM, PAYE, SAM, CIS, PIM, VATGPB)
            </span>
          </li>
          <li className="onboarding__feature">
            <span className="onboarding__feature-icon">★</span>
            <span className="onboarding__feature-text">
              <strong>Favourites &amp; Collections</strong> — Save and organise
              items; add private notes
            </span>
          </li>
        </ul>

        <p className="onboarding__footer">
          Contains public sector information licensed under the Open Government
          License v3.0. Not affiliated with HMRC or HM Government.
        </p>

        <button className="onboarding__cta" onClick={onDismiss}>
          Get Started
        </button>
      </div>
    </div>
  );
}
