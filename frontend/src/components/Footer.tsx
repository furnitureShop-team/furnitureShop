import Link from "next/link";

export const Footer = () => {
  return (
    <footer className="bg-[#121212] text-gray-400 pt-16 pb-8 border-t border-gray-800">
      <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-10">
        {/* О компании */}
        <div>
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/baha_logo_dark.png"
              alt="Баха"
              className="h-14 w-14 rounded-full object-cover"
            />
            <div className="flex flex-col leading-tight">
    <span className="text-xl font-extrabold text-white tracking-tight">
      Баха
    </span>
              <span className="text-[11px] font-bold uppercase tracking-widest text-gray-400">
      Мебельный магазин
    </span>
            </div>
          </Link>

          <p className="mt-4 text-sm text-gray-400 leading-relaxed">
            Создаем уют и комфорт в каждом доме с 2010 года.
          </p>
        </div>

        {/* Покупателям */}
        <div>
          <h4 className="text-yellow-500 font-semibold mb-4 text-sm">Покупателям</h4>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/catalog" className="hover:text-white transition">
                Каталог
              </Link>
            </li>
            <li>
              <Link href="/delivery" className="hover:text-white transition">
                Доставка и оплата
              </Link>
            </li>
            <li>
              <Link href="/guarantee" className="hover:text-white transition">
                Гарантия
              </Link>
            </li>
          </ul>
        </div>

        {/* Компания */}
        <div>
          <h4 className="text-yellow-500 font-semibold mb-4 text-sm">Компания</h4>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/about" className="hover:text-white transition">
                О нас
              </Link>
            </li>
            <li>
              <Link href="/contacts" className="hover:text-white transition">
                Контакты
              </Link>
            </li>
            <li>
              <Link href="/vacancies" className="hover:text-white transition">
                Вакансии
              </Link>
            </li>
          </ul>
        </div>

        {/* Контакты */}
        <div>
          <h4 className="text-yellow-500 font-semibold mb-4 text-sm">Контакты</h4>
          <div className="space-y-2 text-sm">
            <p className="text-white font-medium">+7 (999) 123-45-67</p>
            <p>info@mebelstore.ru</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 mt-16 pt-6 border-t border-gray-800/60 text-center text-xs text-gray-500">
        © 2026 Баха. Все права защищены.
      </div>
    </footer>
  );
};
