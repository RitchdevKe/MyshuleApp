"use server";

/**
 * Backup / export / import / archive are not implemented yet. These actions must not claim success:
 * they report honestly that nothing was done. (Backups are taken at the database server level.)
 */

export async function triggerBackup() {
  return { success: false, message: "Manual backup is not available from the app yet. Database backups are handled on the server by the MY SHULE team." };
}

export async function createExportJob() {
  return { success: false, message: "Bulk export is not available yet. Use the Export buttons on each module's list pages." };
}

export async function startImportWizard() {
  return { success: false, message: "The import wizard is not available yet. Use the import options in Registration." };
}

export async function archiveData() {
  return { success: false, message: "Data archiving is not available yet. Nothing was archived." };
}
