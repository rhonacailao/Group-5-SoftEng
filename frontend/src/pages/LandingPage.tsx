import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import store from "../assets/techstore.jpg";
import team from "../assets/group.jpg";

const features = [
  {
    icon: "fa-users",
    title: "Customers",
    text: "Keep every account, contact and payment term in one searchable record.",
  },
  {
    icon: "fa-box",
    title: "Products",
    text: "Manage your catalogue and see how each price has changed over time.",
  },
  {
    icon: "fa-cart-shopping",
    title: "Sales",
    text: "Record transactions line by line and follow each one by status.",
  },
  {
    icon: "fa-wallet",
    title: "Payments",
    text: "Track what has been paid and which balances are still open.",
  },
  {
    icon: "fa-chart-column",
    title: "Reports",
    text: "Filter your business data and turn it into clear report sheets.",
  },
  {
    icon: "fa-user-shield",
    title: "Access control",
    text: "Give each role the right permissions and protect sensitive pages.",
  },
];

const solutions = [
  {
    title: "Sales and finance",
    tone: "bg-fire text-white",
    items: ["Sales orders", "Payments", "Customer balances", "Reports"],
  },
  {
    title: "Catalogue",
    tone: "bg-dark text-white",
    items: ["Product records", "Units", "Price history", "Lookups"],
  },
  {
    title: "People and control",
    tone: "bg-paper text-dark",
    items: ["Human resources", "Job history", "User management", "Audit log"],
  },
];

const button =
  "inline-block rounded-md px-6 py-3 font-medium shadow-lg transition duration-200 hover:-translate-y-0.5 motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fire";
const wrap = "mx-auto max-w-7xl px-8";
const lift =
  "h-full rounded-xl shadow-lg transition duration-300 hover:-translate-y-1.5 hover:shadow-xl motion-reduce:transform-none";

/** Fades and slides its content in the first time it scrolls into view. */
function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`${className} transition duration-700 ease-out motion-reduce:transition-none ${
        shown
          ? "translate-y-0 opacity-100"
          : "translate-y-8 opacity-0 motion-reduce:translate-y-0 motion-reduce:opacity-100"
      }`}
    >
      {children}
    </div>
  );
}

function LandingPage() {
  return (
    <div className="min-h-screen bg-cream text-dark">
      <Navbar />

      <main>
        <section
          className={`${wrap} grid items-center gap-12 py-16 lg:grid-cols-12`}
        >
          <Reveal className="lg:col-span-5">
            <h1 className="text-5xl font-bold leading-[1.05] tracking-tight md:text-6xl">
              Run your whole business from one place
            </h1>
            <p className="mt-6 max-w-lg text-xl leading-relaxed text-dark-grey md:text-2xl">
              Hope ERP brings your customers, products, sales and payments
              together, so your team always works from the same records.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link
                to="/register"
                className={`${button} bg-fire text-white hover:bg-fire-light`}
              >
                Try for free
              </Link>
              <a
                href="#features"
                className={`${button} bg-paper hover:bg-white`}
              >
                See features
              </a>
            </div>
          </Reveal>

          <Reveal delay={150} className="lg:col-span-7">
            <div className="grid h-[28rem] grid-cols-4 grid-rows-4 gap-3 lg:h-[36rem]">
              <img
                src={store}
                alt="Customers browsing a technology store"
                className="col-span-4 row-span-3 h-full w-full rounded-xl object-cover"
              />
              <div className="rounded-xl bg-fire" aria-hidden="true" />
              <img
                src={team}
                alt="A team working together on laptops"
                className="col-span-2 h-full w-full rounded-xl object-cover"
              />
              <div className="rounded-xl bg-dark" aria-hidden="true" />
            </div>
          </Reveal>
        </section>

        <section id="features" className={`${wrap} py-16`}>
          <h2 className="text-4xl font-bold tracking-tight">
            Essential features
          </h2>
          <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f, i) => (
              <li key={f.title}>
                <Reveal delay={(i % 3) * 100} className="h-full">
                  <div className={`${lift} group bg-paper p-8`}>
                    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-fire text-2xl text-white transition duration-300 group-hover:scale-110 group-hover:bg-dark motion-reduce:transform-none">
                      <i className={`fa-solid ${f.icon}`} aria-hidden="true" />
                    </span>
                    <h3 className="mt-6 text-2xl font-bold">{f.title}</h3>
                    <p className="mt-3 text-lg leading-relaxed text-dark-grey">
                      {f.text}
                    </p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </section>

        <section id="solutions" className={`${wrap} py-16`}>
          <h2 className="max-w-3xl text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            Comprehensive solutions for business excellence
          </h2>
          <p className="mt-5 max-w-2xl text-xl leading-relaxed text-dark-grey">
            From the first sale to the final audit, each team gets the tools it
            needs.
          </p>
          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {solutions.map((s, i) => (
              <Reveal key={s.title} delay={i * 120}>
                <article className={`${lift} ${s.tone} p-8 md:p-10`}>
                  <h3 className="text-3xl font-bold">{s.title}</h3>
                  <ul className="mt-12">
                    {s.items.map((item) => (
                      <li
                        key={item}
                        className="border-t border-current/25 py-4 text-lg"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                </article>
              </Reveal>
            ))}
          </div>
        </section>
      </main>

      <footer className={`${wrap} py-8 text-dark-grey`}>
        © {new Date().getFullYear()} Hope ERP
      </footer>
    </div>
  );
}

export default LandingPage;
