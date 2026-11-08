import { useTranslations } from 'next-intl';
import AdminProductForm from '@/widgets/AdminProductForm/AdminProductForm';

export default function NewProductPage() {
  const t = useTranslations('AdminProducts');

  return (
    <div>
      <h1 className="mb-8 text-3xl font-bold text-gray-900">
        {t('createProduct')}
      </h1>

      <AdminProductForm />
    </div>
  );
}
