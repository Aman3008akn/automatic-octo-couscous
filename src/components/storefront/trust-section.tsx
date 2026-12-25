export function TrustSection() {
  const PILLARS = [
    {
      title: "Quality checked first.",
      description: "Every product passes mandatory quality verification before dispatch and doorstep delivery.",
    },
    {
      title: "Delivery within 7 days.",
      description: "Committed 7-day delivery timeline with instant delay reporting directly to Customer Care.",
    },
    {
      title: "72-hour return & replacement.",
      description: "Need an exchange or refund? Submit a replacement or return request within 72 hours of delivery.",
    },
    {
      title: "1-hour cancel & 24/7 care.",
      description: "Orders remain cancellable for 1 hour after checkout, backed by dedicated Customer Care support.",
    },
  ];

  const METRICS = [
    {
      value: "≤ 7 Days",
      label: "delivery commitment",
      subtext: "Guaranteed delivery window with delay alerts",
    },
    {
      value: "72 Hours",
      label: "return & replacement",
      subtext: "Fast post-delivery exchange or refund",
    },
    {
      value: "1 Hour",
      label: "order cancellation",
      subtext: "Instant cancellation window after ordering",
    },
  ];

  return (
    <section className="relative rounded-2xl bg-navy-900 text-white p-8 sm:p-12 lg:p-16 border border-navy-800 shadow-xl overflow-hidden">
      {/* Background Architectural Accent */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-10 -left-10 w-96 h-96 bg-navy-800/40 rounded-full blur-2xl pointer-events-none" />

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        {/* Left Column: Brand Confidence Statement & 4 Pillars */}
        <div className="lg:col-span-7 space-y-8">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="text-xs font-mono font-bold uppercase tracking-widest text-amber-400">
                WHY CARTYGO
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-extrabold tracking-tight text-white leading-tight">
              BUY WITH CONFIDENCE.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-navy-300 max-w-xl font-medium leading-relaxed">
              We eliminated the chaos of open marketplaces. Cartygo operates on verified authenticity,
              transparent math, and uncompromising customer protection.
            </p>
          </div>

          {/* 4 Trust Pillars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-navy-800">
            {PILLARS.map((pillar) => (
              <div key={pillar.title} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-amber-400 text-sm font-mono font-bold">✓</span>
                  <h3 className="text-base font-bold text-white tracking-tight">
                    {pillar.title}
                  </h3>
                </div>
                <p className="text-xs text-navy-300 leading-relaxed pl-5">
                  {pillar.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Fintech Metric Cards */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {METRICS.map((metric) => (
            <div
              key={metric.label}
              className="rounded-xl bg-navy-800/60 border border-navy-700/70 p-5 sm:p-6 backdrop-blur-sm hover:border-amber-500/40 transition-all duration-300 flex flex-col justify-between group"
            >
              <div className="flex items-baseline justify-between gap-4">
                <div className="text-3xl sm:text-4xl font-extrabold text-amber-400 font-mono tracking-tight group-hover:translate-x-1 transition-transform duration-200">
                  {metric.value}
                </div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-navy-400 border border-navy-700 px-2 py-0.5 rounded-full">
                  AUDITED
                </span>
              </div>
              <div className="mt-2">
                <div className="text-sm font-bold text-white uppercase tracking-wider">
                  {metric.label}
                </div>
                <div className="text-xs text-navy-400 mt-0.5">
                  {metric.subtext}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
