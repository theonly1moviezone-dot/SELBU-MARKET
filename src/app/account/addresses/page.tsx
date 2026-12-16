
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  MapPin,
  Plus,
  Save,
  Star,
  Trash2,
  Pencil,
  X,
} from "lucide-react";
import { useAuth } from "@/components/shared/AuthProvider";
import { supabase } from "@/lib/supabase";
import OrderConfirmationPinManager from "@/components/orders/OrderConfirmationPinManager";

type Address = {
  id: string;
  label: string;
  full_name: string;
  phone: string;
  alternative_phone: string | null;
  country: string;
  region: string;
  district: string;
  ward: string;
  street: string;
  house_number: string | null;
  delivery_instructions: string | null;
  is_default: boolean;
  latitude: number | null;
  longitude: number | null;
  location_captured_at: string | null;
  location_consent_at: string | null;
};

type Draft = Omit<Address, "id">;

const blank: Draft = {
  label: "Home",
  full_name: "",
  phone: "",
  alternative_phone: "",
  country: "Tanzania",
  region: "",
  district: "",
  ward: "",
  street: "",
  house_number: "",
  delivery_instructions: "",
  is_default: false,
  latitude: null,
  longitude: null,
  location_captured_at: null,
  location_consent_at: null,
};

const fields: [keyof Draft, string, boolean][] = [
  ["full_name", "Jina kamili", true],
  ["phone", "Namba ya simu", true],
  ["alternative_phone", "Namba ya simu ya ziada", false],
  ["country", "Nchi", true],
  ["region", "Mkoa", true],
  ["district", "Wilaya", true],
  ["ward", "Kata", true],
  ["street", "Mtaa / Eneo", true],
  ["house_number", "Namba ya nyumba / Jengo", false],
  ["delivery_instructions", "Maelekezo ya ziada", false],
];

export default function AccountAddressesPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [rows, setRows] = useState<Address[]>([]);
  const [draft, setDraft] = useState<Draft>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingRows, setLoadingRows] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  const load = useCallback(async () => {
    if (!user) return;

    setLoadingRows(true);
    setError("");

    const { data, error: queryError } = await supabase
      .from("customer_addresses")
      .select("*")
      .eq("user_id", user.id)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false });

    if (queryError) {
      setError(
        queryError.message.includes("does not exist")
          ? "Jedwali la anwani halijawekwa. Tekeleza migration ya SELBU MARKET."
          : queryError.message
      );
    } else {
      setRows((data ?? []) as Address[]);
    }

    setLoadingRows(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;

    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        void load();
      }
    });

    return () => {
      active = false;
    };
  }, [user, load]);

  function startNew() {
    setEditing(null);

    setDraft({
      ...blank,
      full_name: String(
        user?.user_metadata?.full_name ||
          user?.user_metadata?.name ||
          ""
      ),
      phone: String(user?.user_metadata?.phone || ""),
    });

    setFormOpen(true);
    setNotice("");
    setError("");
  }

  function startEdit(address: Address) {
    setEditing(address.id);

    setDraft({
      label: address.label,
      full_name: address.full_name,
      phone: address.phone,
      alternative_phone: address.alternative_phone || "",
      country: address.country,
      region: address.region,
      district: address.district,
      ward: address.ward,
      street: address.street,
      house_number: address.house_number || "",
      delivery_instructions: address.delivery_instructions || "",
      is_default: address.is_default,
      latitude: address.latitude ?? null,
      longitude: address.longitude ?? null,
      location_captured_at: address.location_captured_at ?? null,
      location_consent_at: address.location_consent_at ?? null,
    });

    setFormOpen(true);
    setNotice("");
    setError("");
  }

  function captureLocationOnce() {
    setError("");
    setNotice("");
    if (!navigator.geolocation) {
      setError("Kivinjari hiki hakiungi mkono GPS. Unaweza kuendelea kuandika anwani kwa mkono.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const capturedAt = new Date().toISOString();
        setDraft((current) => ({
          ...current,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          location_captured_at: capturedAt,
          location_consent_at: capturedAt,
        }));
        setNotice("Mahali ulipo limeongezwa mara moja. GPS haitafuatilia mwendo wako.");
        setBusy(false);
      },
      (geoError) => {
        const message =
          geoError.code === geoError.PERMISSION_DENIED
            ? "Hujaruhusu GPS. Unaweza kuendelea kutumia anwani ya kawaida."
            : geoError.code === geoError.TIMEOUT
              ? "GPS imechukua muda mrefu. Jaribu tena au andika anwani kwa mkono."
              : "Imeshindikana kupata GPS. Hakikisha location imewashwa au andika anwani kwa mkono.";
        setError(message);
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!user) return;

    setBusy(true);
    setError("");
    setNotice("");

    const payload = {
      ...draft,
      full_name: draft.full_name.trim(),
      phone: draft.phone.trim(),
      alternative_phone: draft.alternative_phone?.trim() || null,
      region: draft.region.trim(),
      district: draft.district.trim(),
      ward: draft.ward.trim(),
      street: draft.street.trim(),
      house_number: draft.house_number?.trim() || null,
      delivery_instructions:
        draft.delivery_instructions?.trim() || null,
      is_default: editing
        ? rows.find((row) => row.id === editing)?.is_default ?? false
        : !rows.some((row) => row.is_default),
    };

    const result = editing
      ? await supabase
          .from("customer_addresses")
          .update(payload)
          .eq("id", editing)
          .eq("user_id", user.id)
      : await supabase
          .from("customer_addresses")
          .insert({
            ...payload,
            user_id: user.id,
          });

    if (result.error) {
      setError(result.error.message);
      setBusy(false);
      return;
    }

    setFormOpen(false);
    setNotice("Anwani imehifadhiwa.");

    await load();
    setBusy(false);
  }

  async function setDefault(id: string) {
    if (!user) return;

    setBusy(true);
    setError("");
    setNotice("");

    const { error: rpcError } = await supabase.rpc(
      "set_customer_default_address",
      {
        p_address_id: id,
      }
    );

    if (rpcError) {
      setError(rpcError.message);
    } else {
      setNotice("Anwani chaguomsingi imebadilishwa.");
    }

    await load();
    setBusy(false);
  }

  async function remove(id: string) {
    if (!user) return;

    const confirmed = window.confirm(
      "Una uhakika unataka kufuta anwani hii?"
    );

    if (!confirmed) return;

    setBusy(true);
    setError("");
    setNotice("");

    const { error: deleteError } = await supabase
      .from("customer_addresses")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (deleteError) {
      setError(deleteError.message);
    } else {
      setNotice("Anwani imefutwa.");
    }

    await load();
    setBusy(false);
  }

  if (loading || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf4]">
        Inapakia anwani...
      </main>
    );
  }

  const input =
    "mt-2 w-full rounded-xl border border-[#e9e1d4] bg-white px-4 py-3 text-sm outline-none focus:border-[#e79508]";

  return (
    <main className="min-h-screen bg-[#fffaf4] px-4 py-8 text-[#292622]">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#777168]"
        >
          <ArrowLeft size={17} />
          Rudi Account Center
        </Link>

        <header className="my-6 rounded-3xl bg-[#292622] p-7 text-white">
          <MapPin size={32} className="text-[#f5b942]" />

          <p className="mt-4 text-xs font-bold tracking-widest text-[#f5b942]">
            DELIVERY DETAILS
          </p>

          <h1 className="mt-2 text-3xl font-black">
            Anwani Zangu
          </h1>

          <p className="mt-2 text-sm text-white/70">
            Hifadhi na simamia anwani zako za kupokea oda.
          </p>
        </header>

        <div className="mb-5"><OrderConfirmationPinManager /></div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black">
              Anw ani zilizohifadhiwa
            </h2>

            <p className="text-sm text-[#777168]">
              Unaweza kuwa na anwani nyingi na kuchagua ya msingi.
            </p>
          </div>

          <button
            type="button"
            onClick={startNew}
            className="inline-flex items-center gap-2 rounded-xl bg-[#e79508] px-4 py-3 text-sm font-black text-white"
          >
            <Plus size={17} />
            Ongeza anwani
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {notice && (
          <p
            role="status"
            className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700"
          >
            {notice}
          </p>
        )}

        {formOpen && (
          <form
            onSubmit={save}
            className="mt-5 rounded-2xl border border-[#eee5d8] bg-white p-6"
          >
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-black">
                {editing ? "Hariri anwani" : "Ongeza anwani mpya"}
              </h3>

              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Funga"
              >
                <X />
              </button>
            </div>

            <label className="block text-sm font-bold">
              Aina ya anwani

              <select
                className={input}
                value={draft.label}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    label: e.target.value,
                  })
                }
              >
                <option value="Home">Home</option>
                <option value="Work">Work</option>
                <option value="Other">Other</option>
              </select>
            </label>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {fields.map(([key, label, required]) => (
                <label
                  key={key}
                  className="text-sm font-bold"
                >
                  {label}

                  {key === "delivery_instructions" ? (
                    <textarea
                      rows={3}
                      required={required}
                      className={input}
                      value={String(draft[key] ?? "")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          [key]: e.target.value,
                        })
                      }
                    />
                  ) : (
                    <input
                      required={required}
                      className={input}
                      value={String(draft[key] ?? "")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          [key]: e.target.value,
                        })
                      }
                    />
                  )}
                </label>
              ))}
            </div>

            <div className="mt-5 rounded-xl border border-[#eee5d8] bg-[#fffaf4] p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-bold text-[#292622]">Ongeza mahali ulipo kwa GPS (hiari)</p>
                  <p className="mt-1 text-xs leading-5 text-[#777168]">GPS itatumika mara moja tu baada ya ruhusa yako. Hatufuatilii mwendo wako. Anwani ya kawaida bado inatumika bila GPS.</p>
                </div>
                <button type="button" onClick={captureLocationOnce} disabled={busy} className="shrink-0 rounded-xl border border-[#d9a13b] bg-white px-4 py-3 text-xs font-bold text-[#8a5a08] disabled:opacity-50">
                  <MapPin size={14} className="mr-2 inline"/>Tumia GPS mara moja
                </button>
              </div>
              {draft.latitude !== null && draft.longitude !== null && (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#5e574e]">
                  <span>GPS imehifadhiwa: {draft.latitude.toFixed(5)}, {draft.longitude.toFixed(5)}</span>
                  <button type="button" onClick={()=>setDraft((current)=>({...current,latitude:null,longitude:null,location_captured_at:null,location_consent_at:null}))} className="font-bold text-red-600 underline">Ondoa GPS</button>
                  <a href={`https://www.google.com/maps?q=${draft.latitude},${draft.longitude}`} target="_blank" rel="noreferrer" className="font-bold text-[#9a6500] underline">Angalia ramani</a>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#292622] px-5 py-3 text-sm font-black text-white disabled:opacity-50"
            >
              <Save size={17} />
              {busy ? "Inahifadhi..." : "Hifadhi anwani"}
            </button>
          </form>
        )}

        {loadingRows ? (
          <p className="py-8 text-sm text-[#777168]">
            Inapakia anwani...
          </p>
        ) : rows.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-[#eee5d8] bg-white p-8 text-center">
            <MapPin
              className="mx-auto text-[#d98b00]"
              size={32}
            />

            <h3 className="mt-3 font-black">
              Bado huna anwani
            </h3>

            <p className="mt-1 text-sm text-[#777168]">
              Ongeza anwani ya kwanza ili iwe rahisi wakati wa checkout.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {rows.map((address) => (
              <article
                key={address.id}
                className="rounded-2xl border border-[#eee5d8] bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-black">
                      {address.label === "Home"
                        ? "Nyumbani"
                        : address.label === "Work"
                          ? "Kazini"
                          : "Anwani nyingine"}
                    </h3>

                    {address.is_default && (
                      <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs font-bold text-green-700">
                        <Star size={12} />
                        Chaguomsingi
                      </span>
                    )}
                  </div>

                  <span className="text-xs text-[#8b8174]">
                    {address.country}
                  </span>
                </div>

                <p className="mt-3 text-sm font-bold">
                  {address.full_name}
                </p>

                <p className="text-sm text-[#777168]">
                  {address.phone}
                  {address.alternative_phone
                    ? " · " + address.alternative_phone
                    : ""}
                </p>

                <p className="mt-2 text-sm leading-6 text-[#777168]">
                  {[
                    address.region,
                    address.district,
                    address.ward,
                    address.street,
                    address.house_number,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>

                {address.latitude !== null && address.longitude !== null && (
                  <a href={`https://www.google.com/maps?q=${address.latitude},${address.longitude}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#9a6500] underline">
                    <MapPin size={13}/> Fungua eneo kwenye ramani
                  </a>
                )}

                {address.delivery_instructions && (
                  <p className="mt-2 text-xs text-[#8b8174]">
                    {address.delivery_instructions}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-2 border-t border-[#eee5d8] pt-4">
                  <button
                    type="button"
                    onClick={() => startEdit(address)}
                    className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-bold"
                  >
                    <Pencil size={13} />
                    Hariri
                  </button>

                  {!address.is_default && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void setDefault(address.id)}
                      className="rounded-lg bg-[#fff3dc] px-3 py-2 text-xs font-bold text-[#9a6500]"
                    >
                      Weka msingi
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void remove(address.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-100 px-3 py-2 text-xs font-bold text-red-600"
                  >
                    <Trash2 size={13} />
                    Futa
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
