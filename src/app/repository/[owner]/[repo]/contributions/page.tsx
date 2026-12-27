import Workspace from "@/components/Workspace";
export default function Page({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  return <Workspace params={params} list />;
}
