²×hº×.¶Ø^•«-ãM4¡ýzãÞ›Ê×¬   className={`relative h-20 w-20 overflow-hidden rounded-xl border-2 bg-[#f4eee6] ${selectedImage === item.url ? "border-[#e79508]" : "border-transparent"}`}
                >
                  <Image src={item.url} alt={`${product.name} - picha ${index + 1}`} fill unoptimized sizes="80px" className="object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2"><p className="text-xs font-black uppercase tracking-widest text-[#bd7807]">{product.category ?? "Bidhaa"}</p>{premiumSeller && <PremiumSellerBadge />}</div>
            <h1 className="mt-3 text-3xl font-black sm:text-4xl">{product.name}</h1>
            {offer && pricing ? <div className="mt-5"><span className="inline-flex rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white">PUNGUZO -{Math.round((1 - offer.offer_price / offer.original_price) * 100)}%</span><p className="mt-3 text-sm font-bold text-[#928779] line-through">{money(pricing.original_customer_price ?? product.price)}</p><p className="mt-0.5 text-3xl font-black text-[#d17a00]">{money(pricing.customer_price)}</p></div> : <p className="mt-5 text-2xl font-black text-[#a66a00]">{displayCustomerPrice ? money(displayCustomerPrice) : "Bei haijathibitishwa"}</p>}
            <p className="mt-2 text-xs text-[#8a8175]">Bei inajumuisha commission ya SELBU MARKET.</p>
            <div className="mt-6 rounded-xl bg-[#fffaf4] p-4">
              <p className="text-sm font-semibold">Upatikanaji</p>
              <p className="mt-1 text-sm text-green-700">Inapatikana Â· Stock: {product.stock} {product.quantity_unit && product.quantity_unit !== "piece" ? quantityUnitLabel(product.quantity_unit) : ""}</p>
            </div>
            <div className="mt-6 flex-1">
              <h2 className="font-bold">Maelezo ya bidhaa</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-[#625b53]">{product.description || "Hakuna maelezo yaliyowekwa."}</p>
            </div>
            <button type="button" onClick={() => { if (!pricing) return; addItem({ id: product.id, name: product.name, price: pricing.effective_seller_price, original_price: offer?.original_price, customer_price: pricing.customer_price, original_customer_price: pricing.original_customer_price, image_url: product.image_url, category: product.category, stock: product.stock, quantity_unit: product.quantity_unit }); setAdded(true); }} disabled={!pricing} className="mt-8 inline-flex items-center justify-center gap-2 rounded-xl bg-[#e79508] px-6 py-4 font-black text-white hover:bg-[#cf8100]">
              <ShoppingCart size={18} /> {added ? "Imeongezwa kwenye kikapu" : "Ongeza kwenye kikapu"}
            </button>
            <Link href="/cart" className="mt-3 text-center text-sm font-semibold text-[#8a8175] hover:text-[#a66a00]">Nenda kwenye kikapu</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
