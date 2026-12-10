"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit } from "@/lib/ownership";
import { text, errMsg, loanCounts, ON_LOAN } from "../_lib/server";

const STATUSES = ["AVAILABLE", "MAINTENANCE", "LOST"];
type Res<T = undefined> = { success: true; data: T } | { success: false; error: string };

export async function getBooks() {
  try {
    const tenantId = await requireTenantId();
    const [books, loans] = await Promise.all([
      prisma.libraryBook.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
      loanCounts(tenantId),
    ]);
    const data = books.map((book) => {
      const onLoan = loans.get(book.id) ?? 0;
      const shelved = book.status === "LOST" || book.status === "MAINTENANCE" ? 0 : book.copies - onLoan;
      return {
        id: book.id,
        title: book.title,
        author: book.author,
        isbn: book.isbn,
        category: book.category,
        copies: book.copies,
        // BORROWED was written by older code; availability now comes from active loans.
        status: book.status === "BORROWED" ? "AVAILABLE" : book.status,
        onLoan,
        available: Math.max(0, shelved),
      };
    });
    return { success: true as const, data };
  } catch (error) {
    return { success: false as const, error: errMsg(error, "Could not load the catalogue.") };
  }
}

type BookInput = { title: string; author: string; isbn?: string; category?: string; copies: number; status?: string };

function clean(data: Partial<BookInput>) {
  const title = text(data?.title, 200);
  const author = text(data?.author, 120);
  if (!title) return { error: "Title is required." };
  if (!author) return { error: "Author is required." };
  const copies = Number(data?.copies);
  if (!Number.isInteger(copies) || copies < 1 || copies > 10000) return { error: "Copies must be a whole number of at least 1." };
  const isbn = text(data?.isbn, 20).replace(/[\s-]/g, "");
  if (isbn && !/^(\d{9}[\dX]|\d{13})$/i.test(isbn)) return { error: "ISBN must be 10 or 13 digits." };
  const status = STATUSES.includes(String(data?.status)) ? String(data!.status) : "AVAILABLE";
  return { fields: { title, author, isbn: isbn || null, category: text(data?.category, 60) || null, copies, status } };
}

async function isbnTaken(tenantId: string, isbn: string | null, exceptId?: string) {
  if (!isbn) return false;
  return !!(await prisma.libraryBook.findFirst({ where: { tenantId, isbn, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } }));
}

export async function createBook(data: BookInput): Promise<Res<{ id: string }>> {
  try {
    const c = clean(data);
    if (!c.fields) return { success: false, error: c.error! };
    const actor = await getActor();
    if (await isbnTaken(actor.tenantId, c.fields.isbn)) return { success: false, error: "A book with this ISBN is already in the catalogue. Add copies to it instead." };
    const book = await prisma.libraryBook.create({ data: { tenantId: actor.tenantId, ...stampCreate(actor), ...c.fields } });
    await audit(actor, "CREATE", "LibraryBook", book.id, { title: book.title, copies: book.copies });
    return { success: true, data: { id: book.id } };
  } catch (error) {
    return { success: false, error: errMsg(error) };
  }
}

export async function updateBook(id: string, data: Partial<BookInput>): Promise<Res> {
  try {
    const c = clean(data);
    if (!c.fields) return { success: false, error: c.error! };
    const actor = await getActor();
    const book = await prisma.libraryBook.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { id: true, status: true } });
    if (!book) return { success: false, error: "Book not found." };
    if (await isbnTaken(actor.tenantId, c.fields.isbn, book.id)) return { success: false, error: "Another book already has this ISBN." };
    const onLoan = await prisma.libraryCirculation.count({ where: { tenantId: actor.tenantId, bookId: book.id, status: { in: ON_LOAN } } });
    if (c.fields.copies < onLoan) return { success: false, error: `${onLoan} copies are on loan; copies cannot be fewer than that.` };
    // The edit form has no status field: keep the current one unless a status was sent.
    const fields = { ...c.fields, status: data?.status ? c.fields.status : book.status === "BORROWED" ? "AVAILABLE" : book.status };
    await prisma.libraryBook.updateMany({ where: { id: book.id, tenantId: actor.tenantId }, data: { ...fields, ...stampUpdate(actor) } });
    await audit(actor, "UPDATE", "LibraryBook", book.id, { title: fields.title, copies: fields.copies, status: fields.status });
    return { success: true, data: undefined };
  } catch (error) {
    return { success: false, error: errMsg(error) };
  }
}

export async function deleteBook(id: string): Promise<Res> {
  try {
    const actor = await getActor();
    const book = await prisma.libraryBook.findFirst({ where: { id: String(id), tenantId: actor.tenantId }, select: { id: true, title: true } });
    if (!book) return { success: false, error: "Book not found." };
    const history = await prisma.libraryCirculation.count({ where: { tenantId: actor.tenantId, bookId: book.id } });
    if (history) return { success: false, error: "This book has loan history and cannot be deleted. Mark it as Lost instead." };
    await prisma.libraryBook.deleteMany({ where: { id: book.id, tenantId: actor.tenantId } });
    await audit(actor, "DELETE", "LibraryBook", book.id, { title: book.title });
    return { success: true, data: undefined };
  } catch (error) {
    return { success: false, error: errMsg(error, "Could not delete the book.") };
  }
}

export async function getLibraryStats() {
  try {
    const tenantId = await requireTenantId();
    const now = new Date();
    const [books, borrowed, overdue] = await Promise.all([
      prisma.libraryBook.findMany({ where: { tenantId }, select: { copies: true, status: true } }),
      prisma.libraryCirculation.count({ where: { tenantId, status: { in: ON_LOAN } } }),
      prisma.libraryCirculation.count({ where: { tenantId, status: { in: ON_LOAN }, dueDate: { lt: now } } }),
    ]);
    const totalBooks = books.reduce((n, b) => n + b.copies, 0);
    const offShelf = books.filter((b) => b.status === "LOST" || b.status === "MAINTENANCE").reduce((n, b) => n + b.copies, 0);
    const lost = books.filter((b) => b.status === "LOST").reduce((n, b) => n + b.copies, 0);
    return {
      success: true as const,
      data: { totalBooks, borrowed, overdue, available: Math.max(0, totalBooks - offShelf - borrowed), lost },
    };
  } catch (error) {
    return { success: false as const, error: errMsg(error, "Could not load library stats.") };
  }
}
