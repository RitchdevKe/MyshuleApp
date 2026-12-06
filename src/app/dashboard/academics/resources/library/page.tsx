import { getLibraryCatalogue } from "@/app/actions/resources";
import LibraryClient from "./LibraryClient";

export default async function LibraryPage() {
  const books = await getLibraryCatalogue();
  return <LibraryClient books={books} />;
}
