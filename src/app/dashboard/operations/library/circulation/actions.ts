"use server";

import prisma from "@/lib/prisma";
import { requireTenantId } from "@/lib/tenant";
import { getActor, stampCreate, stampUpdate, audit, userNames } from "@/lib/ownership";
import { text, errMsg, loanCounts, effectiveStatus, ON_LOAN } from "../_lib/server";

type Res = { success: true } | { success: false; error: string };
const TX = { maxWait: 15000, timeout: 30000 };

class UserError extends Error {}

export async function getCirculationData() {
  const tenantId = await requireTenantId();
  const [circulations, books, members, loans] = await Promise.all([
    prisma.libraryCirculation.findMany({
      where: { tenantId },
      include: {
        book: { select: { title: true, author: true } },
        member: { select: { student: { select: { firstName: true, lastName: true, admissionNumber: true } } } },
      },
      orderBy: { issueDate: "desc" },
      take: 500,
    }),
    prisma.libraryBook.findMany({ where: { tenantId }, select: { id: true, title: true, author: true, copies: true, status: true }, orderBy: { title: "asc" } }),
    prisma.libraryMember.findMany({
      where: { tenantId, status: "ACTIVE", student: { status: "ACTIVE" } },
      select: { id: true, maxBooks: true, student: { select: { firstName: true, lastName: true, admissionNumber: true } } },
      orderBy: { student: { firstName: "asc" } },
    }),
    loanCounts(tenantId),
  ]);
  const memberLoans = await prisma.libraryCirculation.groupBy({
    by: ["memberId"],
    where: { tenantId, status: { in: ON_LOAN } },
    _count: { _all: true },
  });
  const memberLoanMap = new Map(memberLoans.map((m) => [m.memberId, m._count._all]));
  const names = await userNames(tenantId, circulations.map((c) => c.createdById));

  return {
    circulations: circulations.map((c) => ({
      id: c.id,
      bookId: c.bookId,
      bookTitle: c.book.title,
      bookAuthor: c.book.author,
      memberName: `${c.member.student.firstName} ${c.member.student.lastName}`,
      admissionNumber: c.member.student.admissionNumber,
      issueDate: c.issueDate.toISOString(),
      dueDate: c.dueDate.toISOString(),
      returnDate: c.returnDate ? c.returnDate.toISOString() : null,
      status: effectiveStatus(c.status, c.dueDate, c.returnDate),
      issuedBy: c.createdById ? names.get(c.createdById) ?? null : null,
    })),
    books: books.map((b) => {
      const onLoan = loans.get(b.id) ?? 0;
      const usable = b.status !== "LOST" && b.status !== "MAINTENANCE";
      return { id: b.id, title: b.title, author: b.author, copies: b.copies, available: usable ? Math.max(0, b.copies - onLoan) : 0, status: b.status };
    }),
    members: members.map((m) => ({
      id: m.id,
      name: `${m.student.firstName} ${m.student.lastName}`,
      admissionNumber: m.student.admissionNumber,
      maxBooks: m.maxBooks,
      onLoan: memberLoanMap.get(m.id) ?? 0,
    })),
  };
}
export type CirculationData = Awaited<ReturnType<typeof getCirculationData>>;

export async function checkoutBook(data: { bookId: string; memberId: string; dueDate: string }): Promise<Res> {
  try {
    const bookId = text(data?.bookId, 64);
    const memberId = text(data?.memberId, 64);
    if (!bookId) return { success: false, error: "Select a book." };
    if (!memberId) return { success: false, error: "Select a member." };
    const due = new Date(String(data?.dueDate ?? ""));
    if (Number.isNaN(due.getTime())) return { success: false, error: "Select a due date." };
    due.setHours(23, 59, 59, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (due < today) return { success: false, error: "Due date cannot be in the past." };
    if (due.getTime() - today.getTime() > 120 * 86400000) return { success: false, error: "Loans can be at most 120 days." };

    const actor = await getActor();
    const id = await prisma.$transaction(async (tx) => {
      // Serialise checkouts of the same book so two librarians cannot issue the last copy twice.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"lib:book:" + bookId}))`;
      const book = await tx.libraryBook.findFirst({ where: { id: bookId, tenantId: actor.tenantId } });
      if (!book) throw new UserError("Book not found.");
      if (book.status === "LOST" || book.status === "MAINTENANCE") throw new UserError(`"${book.title}" is marked ${book.status.toLowerCase()} and cannot be issued.`);
      const member = await tx.libraryMember.findFirst({
        where: { id: memberId, tenantId: actor.tenantId },
        include: { student: { select: { firstName: true, lastName: true, status: true } } },
      });
      if (!member) throw new UserError("Member not found.");
      if (member.status !== "ACTIVE" || member.student.status !== "ACTIVE") throw new UserError("This membership is not active.");
      const [onLoan, memberLoans, sameBook] = await Promise.all([
        tx.libraryCirculation.count({ where: { tenantId: actor.tenantId, bookId, status: { in: ON_LOAN } } }),
        tx.libraryCirculation.count({ where: { tenantId: actor.tenantId, memberId, status: { in: ON_LOAN } } }),
        tx.libraryCirculation.count({ where: { tenantId: actor.tenantId, memberId, bookId, status: { in: ON_LOAN } } }),
      ]);
      if (onLoan >= book.copies) throw new UserError(`No copies of "${book.title}" are available (all ${book.copies} on loan).`);
      if (sameBook) throw new UserError("This member already has a copy of this book.");
      if (memberLoans >= member.maxBooks) throw new UserError(`${member.student.firstName} already has ${memberLoans} of ${member.maxBooks} books allowed.`);
      const row = await tx.libraryCirculation.create({
        data: { tenantId: actor.tenantId, ...stampCreate(actor), bookId, memberId, dueDate: due, status: "ISSUED" },
      });
      return { id: row.id, title: book.title, member: `${member.student.firstName} ${member.student.lastName}` };
    }, TX);
    await audit(actor, "ISSUE", "LibraryCirculation", id.id, { book: id.title, member: id.member, due: due.toISOString().slice(0, 10) });
    return { success: true };
  } catch (e) {
    if (e instanceof UserError) return { success: false, error: e.message };
    return { success: false, error: errMsg(e, "Could not issue the book.") };
  }
}

export async function checkinBook(circulationId: string): Promise<Res> {
  try {
    const actor = await getActor();
    const res = await prisma.libraryCirculation.updateMany({
      where: { id: String(circulationId), tenantId: actor.tenantId, status: { in: ON_LOAN } },
      data: { status: "RETURNED", returnDate: new Date(), ...stampUpdate(actor) },
    });
    if (!res.count) return { success: false, error: "This loan was not found or is already returned." };
    await audit(actor, "RETURN", "LibraryCirculation", String(circulationId));
    return { success: true };
  } catch (e) {
    return { success: false, error: errMsg(e, "Could not return the book.") };
  }
}

export async function markLoanLost(circulationId: string): Promise<Res> {
  try {
    const actor = await getActor();
    const loan = await prisma.libraryCirculation.findFirst({
      where: { id: String(circulationId), tenantId: actor.tenantId, status: { in: ON_LOAN } },
      select: { id: true, bookId: true },
    });
    if (!loan) return { success: false, error: "This loan was not found or is already closed." };
    // A lost copy leaves the collection: close the loan and reduce the book's copies.
    await prisma.$transaction(async (tx) => {
      await tx.libraryCirculation.updateMany({ where: { id: loan.id, tenantId: actor.tenantId }, data: { status: "LOST", ...stampUpdate(actor) } });
      const book = await tx.libraryBook.findFirst({ where: { id: loan.bookId, tenantId: actor.tenantId }, select: { copies: true } });
      if (book && book.copies > 1) {
        await tx.libraryBook.updateMany({ where: { id: loan.bookId, tenantId: actor.tenantId }, data: { copies: book.copies - 1, ...stampUpdate(actor) } });
      } else if (book) {
        await tx.libraryBook.updateMany({ where: { id: loan.bookId, tenantId: actor.tenantId }, data: { status: "LOST", ...stampUpdate(actor) } });
      }
    }, TX);
    await audit(actor, "LOST", "LibraryCirculation", loan.id, { bookId: loan.bookId });
    return { success: true };
  } catch (e) {
    return { success: false, error: errMsg(e, "Could not mark the loan as lost.") };
  }
}
