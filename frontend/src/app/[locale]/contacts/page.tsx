import { getTranslations } from "next-intl/server";

export default async function ContactsPage() {
  const t = await getTranslations("Contacts");

  return (
    <main className="mx-auto min-h-[60vh] max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="rounded-3xl bg-white p-8 shadow-sm sm:p-12">
        <h1 className="text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">
          {t("title")}
        </h1>
        <p className="mt-4 text-gray-600">{t("subtitle")}</p>

        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="rounded-2xl border border-gray-100 p-6">
            <span className="text-sm font-medium text-gray-400">
              {t("addressLabel")}
            </span>
            <p className="mt-1 text-lg font-semibold text-charcoal">
              {t("addressValue")}
            </p>
          </div>
          <div className="rounded-2xl border border-gray-100 p-6">
            <span className="text-sm font-medium text-gray-400">
              {t("phoneLabel")}
            </span>
            <p className="mt-1 text-lg font-semibold text-charcoal">
              {t("phoneValue")}
            </p>
          </div>
          <div className="rounded-2xl border border-gray-100 p-6">
            <span className="text-sm font-medium text-gray-400">
              {t("emailLabel")}
            </span>
            <p className="mt-1 text-lg font-semibold text-charcoal">
              {t("emailValue")}
            </p>
          </div>
          <div className="rounded-2xl border border-gray-100 p-6">
            <span className="text-sm font-medium text-gray-400">
              {t("hoursLabel")}
            </span>
            <p className="mt-1 text-lg font-semibold text-charcoal">
              {t("hoursValue")}
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
