const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const COLLECTIONS_TO_KEEP = new Set([
    'grouprightconfigs',
    'groups',
    'settings',
    'users'
]);

function parseOptions(args) {
    if (args.includes('--help')) return { help: true };

    const options = {
        help: false,
        execute: false,
        dryRun: false,
        backupVerified: false,
        acceptNoBackup: false,
        confirmedDatabase: null
    };

    for (let index = 0; index < args.length; index += 1) {
        switch (args[index]) {
            case '--execute':
                options.execute = true;
                break;
            case '--dry-run':
                options.dryRun = true;
                break;
            case '--backup-verified':
                options.backupVerified = true;
                break;
            case '--accept-no-backup':
                options.acceptNoBackup = true;
                break;
            case '--confirm-db':
                if (!args[index + 1] || args[index + 1].startsWith('--')) {
                    throw new Error('--confirm-db requires the exact database name.');
                }
                options.confirmedDatabase = args[index + 1];
                index += 1;
                break;
            default:
                throw new Error(`Unknown option: ${args[index]}`);
        }
    }

    if (options.execute && options.dryRun) {
        throw new Error('Choose either --dry-run or --execute, not both.');
    }
    if (options.execute && !options.confirmedDatabase) {
        throw new Error('Destructive execution requires --confirm-db <exact-database-name>.');
    }
    if (options.execute && options.backupVerified && options.acceptNoBackup) {
        throw new Error('Choose either --backup-verified or --accept-no-backup, not both.');
    }
    if (options.execute && !options.backupVerified && !options.acceptNoBackup) {
        throw new Error('Destructive execution requires --backup-verified or --accept-no-backup.');
    }

    return options;
}

function showHelp() {
    console.log('Dry run (default): npm run reset-client-data');
    console.log('Execute with a verified backup: npm run reset-client-data -- --execute --backup-verified --confirm-db <exact-database-name>');
    console.log('Execute without a backup (permanent data loss): npm run reset-client-data -- --execute --accept-no-backup --confirm-db <exact-database-name>');
    console.log('Preserves users, groups/rights, and company settings.');
    console.log('Clears all other non-system collections, including item, sales, purchase, returns, and warehouse data.');
}

async function resetDatabase({ execute, confirmedDatabase }) {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is not configured in Backend/.env or the process environment.');
    }

    await mongoose.connect(process.env.MONGO_URI);
    try {
        const database = mongoose.connection.db;
        const databaseName = mongoose.connection.name;

        if (!databaseName) {
            throw new Error('Could not determine the connected database name; refusing to continue.');
        }
        if (execute && confirmedDatabase !== databaseName) {
            throw new Error(`Database name mismatch. Connected to "${databaseName}", not "${confirmedDatabase}".`);
        }

        const metadata = await database.listCollections().toArray();
        const plan = [];

        for (const collectionInfo of metadata) {
            const name = collectionInfo.name;
            if (name.startsWith('system.') || collectionInfo.type === 'view' || COLLECTIONS_TO_KEEP.has(name)) {
                continue;
            }

            const collection = database.collection(name);
            plan.push({ collection, name, count: await collection.countDocuments() });
        }

        console.log(`Connected database: ${databaseName}`);
        console.log(`Mode: ${execute ? 'EXECUTE' : 'DRY RUN — no records will be changed'}`);
        console.log('Preserved collections:', [...COLLECTIONS_TO_KEEP].join(', '));
        for (const entry of plan) {
            console.log(`${execute ? 'Will clear' : 'Would clear'} ${entry.name}: ${entry.count} document(s)`);
        }

        if (!execute) {
            console.log('Dry run complete. No database records were changed.');
            return;
        }

        if (process.argv.includes('--accept-no-backup')) {
            console.warn('Proceeding without a backup; this reset cannot be undone.');
        } else {
            console.warn('Stop the application and verify a restorable database backup before executing this reset.');
        }
        for (const entry of plan) {
            if (entry.count === 0) continue;
            const result = await entry.collection.deleteMany({});
            console.log(`Cleared ${entry.name}: ${result.deletedCount} document(s) removed`);
        }
        console.log('Client data reset completed.');
    } finally {
        await mongoose.disconnect();
    }
}

async function main() {
    const options = parseOptions(process.argv.slice(2));
    if (options.help) {
        showHelp();
        return;
    }

    await resetDatabase(options);
}

if (require.main === module) {
    main().catch(error => {
        console.error('Client data reset failed:', error.message);
        process.exitCode = 1;
    });
}
