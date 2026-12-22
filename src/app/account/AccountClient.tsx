²×hº×.¶Ø^•«-ãM4¡ýôÛ½›Ê×¬cription}
              </p>

              {application?.status === "approved" && sellerRoleActive && (
                <span className="mt-3 inline-flex rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-green-800">
                  Muuzaji ameidhinishwa
                </span>
              )}

              {application?.status === "pending" && (
                <span className="mt-3 inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                  Ombi linasubiri
                </span>
              )}

              {application?.status === "rejected" && (
                <span className="mt-3 inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-800">
                  Ombi halikuidhinishwa
                </span>
              )}
            </div>

            {sellerRoleActive && application?.status === "approved" ? (
              <AccountModeButton
                mode="seller"
                href="/seller"
                className="relative z-20 inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f5b942] px-5 py-3 text-center text-sm font-bold !text-[#292622] shadow-sm transition-colors hover:bg-[#ffca60] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#bd7900] active:scale-[0.98] sm:w-auto"
              >
                {sellerLabel} <ArrowRight size={17} />
              </AccountModeButton>
            ) : (
              <Link href={sellerHref}
                className="relative z-20 inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f5b942] px-5 py-3 text-center text-sm font-bold !text-[#292622] shadow-sm transition-colors hover:bg-[#ffca60] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#bd7900] active:scale-[0.98] sm:w-auto">
                {sellerLabel}
                <ArrowRight size={17} />
              </Link>
            )}
          </div>
        </section>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eee5d8] bg-white p-5">
          <div>
            <h2 className="font-black">
              Unataka kutoka?
            </h2>

            <p className="mt-1 text-sm text-[#777168]">
              Unaweza kutoka kwenye akaunti yako kwa usalama.
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-5 py-3 text-sm font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
          >
            <LogOut size={17} />
            {loggingOut ? "Inatoka..." : "Toka kwenye akaunti"}
          </button>
        </div>

        <footer className="py-7 text-center text-xs text-[#a39b90]">
          SELBU MARKET Â· Account Center
        </footer>
      </div>
    </main>
  );
}
