import { getTranslations } from "next-intl/server";

export default async function AboutPage() {
  const t = await getTranslations("About");

  return (
    <main className="mx-auto min-h-[60vh] max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="rounded-3xl bg-white p-8 shadow-sm sm:p-12">
        <h1 className="text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">
          {t("title")}
        </h1>
        <p className="mt-6 text-lg leading-8 text-gray-600">
          {t("description")}
        </p>

        <div className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-3">
          <div className="rounded-2xl bg-bone p-6">
            <h3 className="text-xl font-semibold text-charcoal">
              {t("feature1Title")}
            </h3>
            <p className="mt-2 text-sm text-gray-600">{t("feature1Desc")}</p>
          </div>
          <div className="rounded-2xl bg-bone p-6">
            <h3 className="text-xl font-semibold text-charcoal">
              {t("feature2Title")}
            </h3>
            <p className="mt-2 text-sm text-gray-600">{t("feature2Desc")}</p>
          </div>
          <div className="rounded-2xl bg-bone p-6">
            <h3 className="text-xl font-semibold text-charcoal">
              {t("feature3Title")}
            </h3>
            <p className="mt-2 text-sm text-gray-600">{t("feature3Desc")}</p>
          </div>
        </div>
      </div>
    </main>
  );
}
