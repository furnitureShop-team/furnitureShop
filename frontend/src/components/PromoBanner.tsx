import Link from "next/link";

export const PromoBanner = () => {
  return (
    <section className="my-8 w-full max-w-7xl mx-auto px-4">
      <div className="bg-charcoal text-white rounded-2xl p-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 shadow-xl relative overflow-hidden">
        <div className="space-y-4 max-w-xl">
          <span className="bg-brand/15 text-brand-light text-xs font-semibold px-3 py-1 rounded-md tracking-wider uppercase">
            Ограниченное предложение
          </span>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight">
            Скидка 20% на все диваны
          </h2>
          <p className="text-gray-300 text-sm md:text-base">
            Успейте обновить интерьер. Промокод:{" "}
            <span className="text-brand-light font-bold">SOFA20</span>
          </p>

          <div className="flex gap-3 pt-2">
            {[
              { val: "02", label: "дней" },
              { val: "23", label: "часов" },
              { val: "54", label: "минут" },
              { val: "57", label: "секунд" },
            ].map((item, idx) => (
              <div key={idx} className="flex flex-col items-center">
                <div className="bg-[#2a2a2a] text-brand-light text-lg font-bold px-3 py-2 rounded-lg min-w-[48px] text-center">
                  {item.val}
                </div>
                <span className="text-[10px] text-gray-400 mt-1">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <Link
            href="/promotions"
            className="bg-brand hover:bg-brand-hover text-charcoal font-semibold px-6 py-3 rounded-full transition-all inline-block shadow-lg"
          >
            Смотреть акции
          </Link>
        </div>
      </div>
    </section>
  );
};