
"use client";

import { useState } from "react";
import {
  getCommissionRate,
  getCommissionAmount,
  getCustomerPrice,
} from "@/components/cart/CartProvider";

export default function CommissionTestPage() {
  const [price, setPrice] = useState("100000");

  const sellerPrice = Math.max(0, Number(price) || 0);
  const rate = getCommissionRate(sellerPrice);
  const commission = getCommissionAmount(sellerPrice);
  const customerPrice = getCustomerPrice(sellerPrice);

  const tests = [
    { price: 5000, rate: 12 },
    { price: 10000, rate: 12 },
    { price: 50000, rate: 12 },
    { price: 50001, rate: 15 },
    { price: 100000, rate: 15 },
    { price: 200000, rate: 15 },
    { price: 200001, rate: 20 },
    { price: 500000, rate: 20 },
  ];

  const money = (value: number) =>
    `TSh ${value.toLocaleString("en-US", {
      maximumFractionDigits: 2,
    })}`;

  return (
    <main className="min-h-screen bg-[#fffaf4] p-5 text-[#292622] sm:p-10">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8">
          <p className="text-sm font-bold tracking-widest text-[#e79508]">
            SELBU MARKET
          </p>
          <h1 className="mt-2 text-3xl font-black">
            Commission Test Center
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Test commission calculations without logging in.
          </p>
        </div>

        <section className="rounded-2xl border border-[#ead9c5] bg-white p-6 shadow-sm">
          <label className="text-sm font-bold">
            Ingiza bei ya seller (TSh)
          </label>

          <input
            type="number"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="mt-3 w-full rounded-xl border border-gray-300 p-4 text-xl font-bold outline-none focus:border-[#e79508]"
            placeholder="100000"
          />

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#fff7e9] p-4">
              <p className="text-xs text-gray-600">Commission rate</p>
              <p className="mt-1 text-2xl font-black text-[#bd7600]">
                {rate}%
              </p>
            </div>

            <div className="rounded-xl bg-[#fff7e9] p-4">
              <p className="text-xs text-gray-600">Seller price</p>
              <p className="mt-1 text-lg font-black">
                {money(sellerPrice)}
              </p>
            </div>

            <div className="rounded-xl bg-[#fff7e9] p-4">
              <p className="text-xs text-gray-600">Commission amount</p>
              <p className="mt-1 text-lg font-black">
                {money(commission)}
              </p>
            </div>

            <div className="rounded-xl bg-green-50 p-4">
              <p className="text-xs text-green-700">
                Customer final price
              </p>
              <p className="mt-1 text-lg font-black text-green-800">
                {money(customerPrice)}
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl bg-[#292622] p-5 text-white">
            <p className="text-xs text-white/60">
              CUSTOMER WILL PAY
            </p>
            <p className="mt-2 text-3xl font-black text-[#e79508]">
              {money(customerPrice)}
            </p>
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-[#ead9c5] bg-white p-6">
          <h2 className="mb-4 text-lg font-black">
            Automatic commission tests
          </h2>

          <div className="space-y-3">
            {tests.map((test) => {
              const actualRate = getCommissionRate(test.price);
              const passed = actualRate === test.rate;

              return (
                <div
                  key={test.price}
                  className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3"
                >
                  <div>
                    <p className="font-semibold">
                      {money(test.price)}
                    </p>
                    <p className="text-xs text-gray-500">
                      Expected: {test.rate}% | Actual: {actualRate}%
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      passed
                        ? "bg-green-100 text-green-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {passed ? "PASS" : "FAIL"}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <p className="mt-6 text-center text-xs text-gray-500">
          This page tests frontend commission calculations only.
          It does not create orders or modify database records.
        </p>
      </div>
    </main>
  );
}
