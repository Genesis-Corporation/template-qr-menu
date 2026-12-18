type Props = {
  id?: string;
  title: string;
};

export default function CategoryHeader({ id, title }: Props) {
  return (
    <h2
      id={id}
      className="mx-6 mb-4 rounded-2xl bg-white/80 px-4 py-3 text-center text-2xl font-bold text-neutral-900 shadow-[0px_0px_6px_1px_rgba(0,0,0,0.2)] dark:bg-neutral-900/80 dark:text-neutral-100 dark:shadow-[0px_0px_6px_1px_rgba(255,255,255,0.3)]"
    >
      {title}
    </h2>
  );
}
