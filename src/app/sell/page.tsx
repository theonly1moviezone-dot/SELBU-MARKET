
"use client";

import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Store,
  Package,
  ShoppingBag,
  ChartNoAxesCombined,
  Truck,
  ShieldCheck,
  CheckCircle2,
  Clock3,
  XCircle,
  LoaderCircle,
} from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import { supabase } from "@/lib/supabase";

type SellerApplication = {
  id: string;
  business_name: string;
  phone: string | null;
  business_description: string | null;
  status: "pending" | "approved" | "rejected";
};

const benefits = [
  {
    icon: Package,
    title: "Simamia bidhaa zako",
    description: "Ongeza bidhaa, picha, bei na idadi ya bidhaa ulizonazo.",
  },
  {
    icon: ShoppingBag,
    title: "Pokea oda za wateja",
    description: "Fuatilia oda za bidhaa zako kupitia eneo lako la muuzaji.",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Fuatilia biashara yako",
    description: "Pata taarifa za mauzo na mwenendo wa biashara yako.",
  },
  {
    icon: Truck,
    title: "Simamia delivery",
    description: "Fuatilia hatua za usafirishaji wa bidhaa kwa wateja.",
  },
];

export default function SellPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [application, setApplication] =
    useState<SellerApplication | null>(null);
  const [sellerRoleActive, setSellerRoleActive] = useState(false);
  const [buyerRoleActive, setBuyerRoleActive] = useState(false);
  const [reapplying, setReapplying] = useState(false);

  const [sellerName, setSellerName] = useState("");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    async function loadSellerInformation() {
      try {
        const { data: authData, error: authError } =
          await supabase.auth.getUser();

        if (authError) throw authError;

        if (!authData.user) {
          setUserId(null);
          return;
        }

        setUserId(authData.user.id);

        setSellerName(
          authData.user.user_metadata?.full_name || ""
        );

        const [applicationResult, accessResult] = await Promise.all([
          supabase
            .from("seller_applications")
            .select("id, business_name, phone, business_description, status")
            .eq("user_id", authData.user.id)
            .maybeSingle(),
          supabase.rpc("account_my_access_v1"),
        ]);

        if (applicationResult.error) throw applicationResult.error;
        if (accessResult.error) throw accessResult.error;

        if (applicationResult.data) {
          const savedApplication = applicationResult.data as SellerApplication;
          setApplication(savedApplication);
          setSellerName(savedApplication.business_name || authData.user.user_metadata?.full_name || "");
          setPhone(savedApplication.phone || "");
          setDescription(savedApplication.business_description || "");
        }
        const accessData = accessResult.data as { roles?: unknown } | null;
        setSellerRoleActive(Array.isArray(accessData?.roles) && accessData.roles.includes("seller"));
        setBuyerRoleActive(Array.isArray(accessData?.roles) && accessData.roles.includes("buyer"));
      } catch (error) {
        console.error("Seller information error:", error);
        setErrorMessage(
          "Imeshindikana kupata taarifa zako. Tafadhali refresh ukurasa ujaribu tena."
        );
      } finally {
        setLoading(false);
      }
    }

    loadSellerInformation();
  }, []);

  async function handleApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setErrorMessage("");
    setSuccessMessage("");

    if (!userId) {
      setErrorMessage("Tafadhali ingia kwenye akaunti yako kwanza.");
      return;
    }

    if (!sellerName.trim()) {
      setErrorMessage("Tafadhali weka jina lako au jina la duka lako.");
      return;
    }

    setSubmitting(true);

    try {
      const { data, error } = await supabase
        .from("seller_applications")
        .insert({
          user_id: userId,
          business_name: sellerName.trim(),
          phone: phone.trim() || null,
          business_description: description.trim() || null,
          status: "pending",
        })
        .select(
          "id, business_name, phone, business_description, status"
        )
        .single();

      if (error) throw error;

      setApplication(data as SellerApplication);
      setSuccessMessage(
        "Ombi lako limetumwa kikamilifu. Taarifa za ombi lako zinaweza kuonekana hapa."
      );
    } catch (error) {
      console.error("Seller application error:", error);

      setErrorMessage(
        "Ombi halijatumwa. Huenda tayari una ombi au kuna tatizo la mtandao. Tafadhali jaribu tena."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSellerReactivation() {
    setErrorMessage("");
    setSuccessMessage("");
    setReapplying(true);
    try {
      const { error } = await supabase.rpc("account_request_seller_reactivation_v1", {
        p_business_name: sellerName.trim(),
        p_phone: phone.trim() || null,
        p_business_description: description.trim() || null,
      });
      if (error) {
        setErrorMessage(error.message || "Ombi la kujiunga tena halikutumwa.");
        setReapplying(false);
        return;
      }
      if (application) setApplication({ ...application, status: "pending" });
      setSuccessMessage("Ombi lako jipya limetumwa. Seller access itawashwa tena baada ya kuidhinishwa.");
      setReapplying(false);
    } catch {
      setErrorMessage("Muunganisho umekatika. Hakikisha intaneti ipo kisha ujaribu tena.");
      setReapplying(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#fffaf4] text-[#292622]">
      <header className="border-b border-[#eee4d9] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-5 sm:px-6">
          <Link href="/" className="shrink-0">
            <BrandLogo size="medium" />
          </Link>

          <nav className="flex items-center gap-3">
            {userId && !buyerRoleActive && (
              <Link href="/become-buyer" className="rounded-xl bg-[#e79508] px-3 py-2 text-xs font-black text-white hover:bg-[#c77e00] sm:px-4 sm:text-sm">
                Become a Buyer
              </Link>
            )}
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-sm font-bold text-[#746b61] hover:text-[#e79508]"
            >
              <ArrowLeft size={17} />
              Rudi dukani
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-24">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-[#fff0d5] px-4 py-2 text-xs font-black tracking-wider text-[#bd7807]">
            <Store size={15} />
            SELBU MARKET SELLER CENTER
          </span>

          <h1 className="mt-7 max-w-xl text-4xl font-black leading-tight tracking-tight sm:text-5xl lg:text-6xl">
            Anza kuuza bidhaa zako kupitia{" "}
            <span className="text-[#e79508]">SELBU MARKET.</span>
          </h1>

          <p className="mt-6 max-w-xl text-base leading-8 text-[#746b61]">
            Unaweza kuuza kama mtu binafsi au kujiunga na mfumo
            maalumu wa biashara yako. Huhitaji kuwa na kampuni
            iliyosajiliwa ili kuanza safari yako ya kuuza bidhaa.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            {!userId ? (
              <>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#e79508] px-7 py-4 text-sm font-black text-white transition hover:bg-[#c77e00]"
                >
                  Nataka kuuza bidhaa
                  <ArrowRight size={18} />
                </Link>

                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-full border border-[#e6d9ca] bg-white px-7 py-4 text-sm font-bold text-[#292622] transition hover:border-[#e79508]"
                >
                  Tayari nina akaunti
                </Link>
              </>
            ) : (
              <a
                href="#seller-application"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#e79508] px-7 py-4 text-sm font-black text-white transition hover:bg-[#c77e00]"
              >
                {application ? "Angalia ombi langu" : "Omba kuwa muuzaji"}
                <ArrowRight size={18} />
              </a>
            )}
          </div>

          <div className="mt-7 flex items-start gap-3 text-sm leading-6 text-[#746b61]">
            <ShieldCheck className="mt-1 shrink-0 text-[#e79508]" size={19} />
            <p>
              Kila mtu anaweza kuomba kuuza. Uidhinishaji wa
              muuzaji ni hatua tofauti na verification maalumu
              ya biashara.
            </p>
          </div>
        </div>

        <div className="relative">
          <div className="rounded-[2rem] bg-[#f5e8d7] p-5 sm:p-8">
            <div className="rounded-2xl bg-white p-6 shadow-sm sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold tracking-widest text-[#bd7807]">
                    SELLER CENTER
                  </p>
                  <h2 className="mt-2 text-2xl font-black">
                    Duka lako, biashara yako
                  </h2>
                </div>
                <div className="rounded-xl bg-[#fff0d5] p-3 text-[#e79508]">
                  <Store size={27} />
                </div>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {benefits.map((benefit) => {
                  const Icon = benefit.icon;

                  return (
                    <div
                      key={benefit.title}
                      className="rounded-xl border border-[#eee4d9] p-4"
                    >
                      <Icon className="mb-3 text-[#e79508]" size={23} />
                      <h3 className="text-sm font-black">
                        {benefit.title}
                      </h3>
                      <p className="mt-2 text-xs leading-5 text-[#746b61]">
                        {benefit.description}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 rounded-xl bg-[#fff7e9] p-4">
                <p className="text-sm font-bold text-[#9b650c]">
                  Anza safari yako ya biashara leo.
                </p>
                <p className="mt-1 text-xs leading-5 text-[#746b61]">
                  Jisajili, tuma ombi la kuwa muuzaji na fuatilia
                  hatua za kujiunga na mfumo wetu.
                </p>
              </div>
            </div>
          </div>

          <div className="pointer-events-none absolute -right-5 -top-5 -z-10 h-32 w-32 rounded-full bg-[#e79508]/15 blur-2xl" />
        </div>
      </section>

      {/* SELLER APPLICATION */}
      <section
        id="seller-application"
        className="border-t border-[#eee4d9] bg-white px-4 py-14 sm:px-6"
      >
        <div className="mx-auto max-w-3xl">
          <div className="text-center">
            <p className="text-xs font-black tracking-widest text-[#bd7807]">
              SELLER APPLICATION
            </p>

            <h2 className="mt-3 text-3xl font-black">
              Jiunge kama muuzaji
            </h2>

            <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-[#746b61]">
              Jaza taarifa zako ili kuomba kujiunga na mfumo wa
              wauzaji. Unaweza kutumia jina lako binafsi au jina
              la duka lako.
            </p>
          </div>

          {loading ? (
            <div className="mt-10 flex items-center justify-center gap-3 py-10 text-sm text-[#746b61]">
              <LoaderCircle className="animate-spin" size={20} />
              Inatafuta taarifa zako...
            </div>
          ) : !userId ? (
            <div className="mt-8 rounded-2xl border border-[#eee4d9] bg-[#fffaf4] p-6 text-center sm:p-8">
              <p className="text-sm leading-7 text-[#746b61]">
                Ili kutuma ombi la kuwa muuzaji, unatakiwa kwanza
                kuwa na akaunti ya SELBU MARKET.
              </p>

              <div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row">
                <Link
                  href="/register"
                  className="rounded-full bg-[#e79508] px-7 py-3 text-sm font-bold text-white hover:bg-[#c77e00]"
                >
                  Tengeneza akaunti
                </Link>

                <Link
                  href="/login"
                  className="rounded-full border border-[#e6d9ca] bg-white px-7 py-3 text-sm font-bold hover:border-[#e79508]"
                >
                  Ingia kwenye akaunti
                </Link>
              </div>
            </div>
          ) : application?.status === "approved" && !sellerRoleActive ? (
            <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
              <h3 className="text-lg font-black text-amber-900">Seller access imezimwa</h3>
              <p className="mt-3 text-sm leading-7 text-amber-900">Unaweza kuomba tena kujiunga bila kutengeneza akaunti mpya. Taarifa za biashara na historia yako zitaendelea kuhifadhiwa. Ombi jipya litahitaji kuidhinishwa kabla ya kufungua Seller Dashboard.</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-[#51463a]">Jina la biashara
                  <input value={sellerName} onChange={(event) => setSellerName(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#e6d9ca] bg-white px-3 text-sm font-normal" />
                </label>
                <label className="text-xs font-bold text-[#51463a]">Namba ya simu
                  <input value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#e6d9ca] bg-white px-3 text-sm font-normal" />
                </label>
              </div>
              <label className="mt-3 block text-xs font-bold text-[#51463a]">Maelezo ya biashara
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="mt-2 w-full rounded-xl border border-[#e6d9ca] bg-white px-3 py-3 text-sm font-normal" />
              </label>
              {errorMessage && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{errorMessage}</p>}
              {successMessage && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{successMessage}</p>}
              <button type="button" onClick={() => void handleSellerReactivation()} disabled={reapplying || !sellerName.trim()} className="mt-5 rounded-full bg-[#e79508] px-6 py-3 text-sm font-black text-white disabled:opacity-60">{reapplying ? "Inatuma ombi..." : "Omba tena kuwa muuzaji"}</button>
            </div>
          ) : application?.status === "approved" && sellerRoleActive ? (
            <div className="mt-8 rounded-2xl border border-green-200 bg-green-50 p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="text-green-700" size={27} />
                <h3 className="text-lg font-black text-green-800">
                  Ombi lako limeidhinishwa
                </h3>
              </div>

              <p className="mt-3 text-sm leading-7 text-green-800">
                Hongera! Ombi lako la kujiunga kama muuzaji
                limeidhinishwa.
              </p>

              <Link
                href="/seller"
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-green-700 px-6 py-3 text-sm font-bold text-white hover:bg-green-800"
              >
                Fungua Seller Dashboard
                <ArrowRight size={17} />
              </Link>
            </div>
          ) : application?.status === "pending" ? (
            <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <Clock3 className="text-amber-700" size={27} />
                <h3 className="text-lg font-black text-amber-800">
                  Ombi lako linasubiri ukaguzi
                </h3>
              </div>

              <p className="mt-3 text-sm leading-7 text-amber-800">
                Tumepokea ombi lako. Tafadhali subiri mpaka
                likaguliwe na kuidhinishwa.
              </p>

              <div className="mt-5 rounded-xl bg-white/70 p-4 text-sm text-[#746b61]">
                <p>
                  <strong>Jina la muuzaji:</strong>{" "}
                  {application.business_name}
                </p>
                <p className="mt-2">
                  <strong>Hali:</strong> Pending
                </p>
              </div>
            </div>
          ) : application?.status === "rejected" ? (
            <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <XCircle className="text-red-700" size={27} />
                <h3 className="text-lg font-black text-red-800">
                  Ombi halijaidhinishwa
                </h3>
              </div>

              <p className="mt-3 text-sm leading-7 text-red-800">
                Ombi lako halijaidhinishwa kwa sasa. Tafadhali
                wasiliana na timu ya SELBU MARKET kwa maelezo zaidi.
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleApplication}
              className="mt-8 space-y-5 rounded-2xl border border-[#eee4d9] bg-[#fffdfa] p-5 sm:p-8"
            >
              <div>
                <label
                  htmlFor="sellerName"
                  className="mb-2 block text-sm font-bold text-[#51463a]"
                >
                  Jina lako au jina la duka
                </label>

                <input
                  id="sellerName"
                  type="text"
                  value={sellerName}
                  onChange={(event) => setSellerName(event.target.value)}
                  placeholder="Mfano: Juma au Juma Fashion"
                  required
                  className="h-12 w-full rounded-xl border border-[#e6d9ca] bg-white px-4 text-sm outline-none focus:border-[#e79508] focus:ring-2 focus:ring-[#e79508]/15"
                />

                <p className="mt-2 text-xs leading-5 text-[#8a8177]">
                  Huhitaji kuwa na kampuni au cheti cha usajili
                  wa biashara ili kujaza sehemu hii.
                </p>
              </div>

              <div>
                <label
                  htmlFor="sellerPhone"
                  className="mb-2 block text-sm font-bold text-[#51463a]"
                >
                  Namba ya simu
                </label>

                <input
                  id="sellerPhone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Mfano: 07XXXXXXXX"
                  className="h-12 w-full rounded-xl border border-[#e6d9ca] bg-white px-4 text-sm outline-none focus:border-[#e79508] focus:ring-2 focus:ring-[#e79508]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="sellerDescription"
                  className="mb-2 block text-sm font-bold text-[#51463a]"
                >
                  Eleza bidhaa unazotaka kuuza
                </label>

                <textarea
                  id="sellerDescription"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Eleza kwa kifupi aina ya bidhaa unazopanga kuuza..."
                  rows={4}
                  className="w-full rounded-xl border border-[#e6d9ca] bg-white px-4 py-3 text-sm outline-none focus:border-[#e79508] focus:ring-2 focus:ring-[#e79508]/15"
                />
              </div>

              {errorMessage && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-700">
                  {errorMessage}
                </div>
              )}

              {successMessage && (
                <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm leading-6 text-green-800">
                  {successMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#e79508] px-6 py-3 text-sm font-black text-white transition hover:bg-[#c77e00] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <LoaderCircle className="animate-spin" size={18} />
                    Inatuma ombi...
                  </>
                ) : (
                  <>
                    Tuma ombi la kuwa muuzaji
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* BUSINESS INFORMATION */}
      <section className="border-t border-[#eee4d9] bg-[#fffaf4] px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-3xl rounded-3xl border border-[#eadbca] bg-white p-6 sm:p-9">
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-[#fff0d5] p-3 text-[#e79508]">
              <Store size={25} />
            </div>

            <div>
              <h2 className="text-xl font-black">
                Una biashara unayotaka kuhamishia SELBU MARKET?
              </h2>

              <p className="mt-3 text-sm leading-7 text-[#746b61]">
                Tutakuwa na sehemu maalumu ya biashara kwenye
                Settings. Huko utaweza kuweka taarifa za biashara,
                kuomba nafasi maalumu za kupost bidhaa na kupitia
                hatua za verification ya biashara yako.
              </p>

              <p className="mt-3 text-xs leading-6 text-[#8a8177]">
                Huduma hii ni tofauti na ombi la kawaida la
                kuuza kama mtu binafsi. Mfumo wake maalumu
                utaongezwa katika hatua inayofuata ya maendeleo.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-[#eee4d9] bg-white px-4 py-12 text-center">
        <h2 className="text-2xl font-black">
          Wewe ni mnunuzi tu?
        </h2>

        <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-[#746b61]">
          Hakuna tatizo. Huhitaji kufungua duka ili kununua
          bidhaa kwenye SELBU MARKET.
        </p>

        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 font-bold text-[#d88a08] hover:text-[#292622]"
        >
          Endelea kununua
          <ArrowRight size={17} />
        </Link>
      </section>

      <footer className="bg-[#292622] px-4 py-7 text-center text-xs text-white/70">
        © {new Date().getFullYear()} SELBU MARKET. Haki zote zimehifadhiwa.
      </footer>
    </main>
  );
}
